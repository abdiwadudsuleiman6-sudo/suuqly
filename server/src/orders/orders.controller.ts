import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { Model } from 'mongoose';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthPayload, CurrentUser, JwtAuthGuard } from '../common/auth.guard';
import { MpesaService } from '../mpesa/mpesa.service';
import {
  OrderEntity,
  ProductEntity,
  stripMongo,
  SupplierEntity,
  UserEntity,
} from '../schemas';
import { GarissaZone, Order, OrderItem, PaymentMethod } from '../types';
import {
  DEFAULT_PRODUCT_IMAGE,
  getDeliveryFeeForZone,
  getEffectiveUnitPrice,
} from '../utils/pricing';

@ApiTags('Orders')
@ApiBearerAuth()
@Controller('orders')
@UseGuards(JwtAuthGuard)
export class OrdersController {
  constructor(
    @InjectModel(OrderEntity.name) private readonly orderModel: Model<OrderEntity>,
    @InjectModel(ProductEntity.name) private readonly productModel: Model<ProductEntity>,
    @InjectModel(SupplierEntity.name) private readonly supplierModel: Model<SupplierEntity>,
    @InjectModel(UserEntity.name) private readonly userModel: Model<UserEntity>,
    private readonly mpesaService: MpesaService
  ) {}

  @Post('checkout')
  async checkout(
    @CurrentUser() auth: AuthPayload,
    @Body()
    body: {
      items?: { productId: string; quantity: number }[];
      deliveryZone?: GarissaZone;
      deliveryAddress?: string;
      buyerPhone?: string;
      paymentMethod?: PaymentMethod;
    }
  ) {
    const { items, deliveryZone, deliveryAddress, buyerPhone, paymentMethod } = body;

    if (!items || !Array.isArray(items) || items.length === 0) {
      throw new BadRequestException('Your cart is empty.');
    }
    if (!deliveryZone || !deliveryAddress) {
      throw new BadRequestException('Garissa delivery zone and address details are required.');
    }

    const buyer = await this.userModel.findOne({ id: auth.userId }).lean();
    if (!buyer) {
      throw new NotFoundException('Buyer account not found.');
    }

    const productIds = items.map((i) => i.productId);
    const productDocs = await this.productModel
      .find({ id: { $in: productIds }, status: 'active' })
      .lean();
    const productMap = new Map(productDocs.map((p) => [p.id, p]));

    const supplierIds = [...new Set(productDocs.map((p) => p.supplierId))];
    const supplierDocs = await this.supplierModel.find({ id: { $in: supplierIds } }).lean();
    const supplierMap = new Map(supplierDocs.map((s) => [s.id, s]));

    const groupedBySupplier = new Map<
      string,
      { supplierName: string; orderItems: OrderItem[]; subtotalKes: number }
    >();

    for (const cartItem of items) {
      const product = productMap.get(cartItem.productId);
      if (!product) {
        throw new BadRequestException(`Product ${cartItem.productId} is unavailable.`);
      }
      const qty = Math.floor(Number(cartItem.quantity));
      if (!qty || qty < product.moq) {
        throw new BadRequestException(
          `"${product.title}" requires a minimum order (MOQ) of ${product.moq} ${product.unit}.`
        );
      }
      if (qty > product.stock) {
        throw new BadRequestException(
          `Only ${product.stock} ${product.unit} remaining for "${product.title}".`
        );
      }

      const supplier = supplierMap.get(product.supplierId);
      if (!supplier) {
        throw new BadRequestException(`Supplier missing for "${product.title}".`);
      }

      const effectiveUnitPrice = getEffectiveUnitPrice(
        product.unitPriceKes,
        product.priceTiers,
        qty
      );
      const lineTotal = effectiveUnitPrice * qty;

      const existingGroup = groupedBySupplier.get(supplier.id) || {
        supplierName: supplier.name,
        orderItems: [],
        subtotalKes: 0,
      };
      existingGroup.orderItems.push({
        productId: product.id,
        title: product.title,
        image: product.images[0] || DEFAULT_PRODUCT_IMAGE,
        unit: product.unit,
        quantity: qty,
        unitPriceKes: effectiveUnitPrice,
        lineTotalKes: lineTotal,
      });
      existingGroup.subtotalKes += lineTotal;
      groupedBySupplier.set(supplier.id, existingGroup);
    }

    // Deduct stock after validation
    await Promise.all(
      items.map((cartItem) => {
        const qty = Math.floor(Number(cartItem.quantity));
        return this.productModel.updateOne(
          { id: cartItem.productId },
          { $inc: { stock: -qty, soldCount: qty } }
        );
      })
    );

    const now = new Date().toISOString();
    const checkoutGroupId = `GRP-${randomUUID().slice(0, 8).toUpperCase()}`;
    const deliveryFeePerSupplier = getDeliveryFeeForZone(deliveryZone);
    const chosenMethod: PaymentMethod = paymentMethod === 'cod' ? 'cod' : 'mpesa';
    const phoneToUse = (buyerPhone || buyer.phone).trim();

    const createdOrders: Order[] = [];
    for (const [supplierId, group] of groupedBySupplier.entries()) {
      const orderData: Order = {
        id: `ord-${randomUUID().slice(0, 8)}`,
        orderNumber: `SUQ-${Math.floor(100000 + Math.random() * 900000)}`,
        checkoutGroupId,
        buyerId: buyer.id,
        buyerName: buyer.name,
        buyerPhone: phoneToUse,
        supplierId,
        supplierName: group.supplierName,
        items: group.orderItems,
        subtotalKes: group.subtotalKes,
        deliveryFeeKes: deliveryFeePerSupplier,
        totalKes: group.subtotalKes + deliveryFeePerSupplier,
        deliveryZone,
        deliveryAddress: deliveryAddress.trim(),
        paymentMethod: chosenMethod,
        paymentStatus: 'pending',
        status: 'Pending',
        timeline: [
          {
            status: 'Pending',
            timestamp: now,
            note:
              chosenMethod === 'mpesa'
                ? 'Order created — awaiting M-Pesa Daraja Escrow STK confirmation'
                : 'Order created — Cash on Delivery selected',
          },
        ],
        createdAt: now,
      };
      const doc = await this.orderModel.create(orderData);
      createdOrders.push(stripMongo<Order>(doc));
    }

    const grandTotalKes = createdOrders.reduce((sum, o) => sum + o.totalKes, 0);

    let mpesaTransaction = null;
    if (chosenMethod === 'mpesa') {
      mpesaTransaction = await this.mpesaService.initiateStkPush({
        phone: phoneToUse,
        amountKes: grandTotalKes,
        orderIds: createdOrders.map((o) => o.id),
        accountReference: createdOrders[0].orderNumber,
        transactionDesc: 'Suuqly Escrow',
      });
    }

    return {
      checkoutGroupId,
      orders: createdOrders,
      totalKes: grandTotalKes,
      mpesaTransaction,
    };
  }

  @Get('my')
  async myOrders(@CurrentUser() auth: AuthPayload) {
    const docs = await this.orderModel
      .find({ buyerId: auth.userId })
      .sort({ createdAt: -1 })
      .lean();
    return { orders: docs.map((o) => stripMongo<Order>(o)) };
  }

  @Get(':id')
  async getOrder(@Param('id') id: string, @CurrentUser() auth: AuthPayload) {
    const orderDoc = await this.orderModel.findOne({ id }).lean();
    if (!orderDoc) {
      throw new NotFoundException('Order not found');
    }
    const canAccess =
      auth.role === 'admin' ||
      orderDoc.buyerId === auth.userId ||
      (auth.businessId && orderDoc.supplierId === auth.businessId);
    if (!canAccess) {
      throw new ForbiddenException('Access denied');
    }
    return { order: stripMongo<Order>(orderDoc) };
  }

  @Post(':id/retry-mpesa')
  @HttpCode(200)
  async retryMpesa(
    @Param('id') id: string,
    @CurrentUser() auth: AuthPayload,
    @Body() body: { phone?: string }
  ) {
    const order = await this.orderModel.findOne({ id, buyerId: auth.userId }).lean();
    if (!order) {
      throw new NotFoundException('Order not found');
    }
    if (order.paymentStatus === 'paid') {
      throw new BadRequestException('Order is already paid.');
    }
    const phone = body?.phone || order.buyerPhone;
    const tx = await this.mpesaService.initiateStkPush({
      phone,
      amountKes: order.totalKes,
      orderIds: [order.id],
      accountReference: order.orderNumber,
      transactionDesc: 'Suuqly Retry',
    });
    return { mpesaTransaction: tx };
  }
}
