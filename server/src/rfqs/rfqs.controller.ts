import {
  BadRequestException,
  Body,
  Controller,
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
import {
  OrderEntity,
  ProductEntity,
  RfqEntity,
  stripMongo,
  SupplierEntity,
  UserEntity,
} from '../schemas';
import { GarissaZone, Order, RFQ } from '../types';
import { DEFAULT_PRODUCT_IMAGE, getDeliveryFeeForZone } from '../utils/pricing';

@ApiTags('RFQs')
@ApiBearerAuth()
@Controller('rfqs')
@UseGuards(JwtAuthGuard)
export class RfqsController {
  constructor(
    @InjectModel(RfqEntity.name) private readonly rfqModel: Model<RfqEntity>,
    @InjectModel(UserEntity.name) private readonly userModel: Model<UserEntity>,
    @InjectModel(ProductEntity.name) private readonly productModel: Model<ProductEntity>,
    @InjectModel(SupplierEntity.name) private readonly supplierModel: Model<SupplierEntity>,
    @InjectModel(OrderEntity.name) private readonly orderModel: Model<OrderEntity>
  ) {}

  @Post()
  async create(
    @CurrentUser() auth: AuthPayload,
    @Body()
    body: {
      productId?: string;
      productTitle?: string;
      supplierId?: string;
      quantity?: number;
      unit?: string;
      targetPriceKes?: number;
      deliveryZone?: GarissaZone;
      notes?: string;
    }
  ) {
    const buyer = await this.userModel.findOne({ id: auth.userId }).lean();
    if (!buyer) {
      throw new NotFoundException('Buyer not found');
    }

    const {
      productId,
      productTitle,
      supplierId,
      quantity,
      unit = 'pcs',
      targetPriceKes,
      deliveryZone = 'Garissa Town',
      notes = '',
    } = body;

    if (!quantity || Number(quantity) < 1) {
      throw new BadRequestException('Please specify a valid quantity.');
    }

    const product = productId
      ? await this.productModel.findOne({ id: productId }).lean()
      : null;
    const resolvedSupplierId = supplierId || product?.supplierId;
    const supplier = resolvedSupplierId
      ? await this.supplierModel.findOne({ id: resolvedSupplierId }).lean()
      : null;

    const title = product?.title || productTitle?.trim();
    if (!title) {
      throw new BadRequestException('Product or service title is required.');
    }

    const now = new Date().toISOString();
    const rfqData: RFQ = {
      id: `rfq-${randomUUID().slice(0, 8)}`,
      rfqNumber: `RFQ-2026-${Math.floor(1000 + Math.random() * 9000)}`,
      productId: product?.id,
      productTitle: title,
      supplierId: supplier?.id,
      supplierName: supplier?.name || 'Open Garissa Marketplace',
      buyerId: buyer.id,
      buyerName: buyer.name,
      buyerPhone: buyer.phone,
      buyerEmail: buyer.email,
      quantity: Math.floor(Number(quantity)),
      unit: product?.unit || unit,
      targetPriceKes: targetPriceKes ? Number(targetPriceKes) : undefined,
      deliveryZone,
      notes: notes.trim(),
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    };

    const doc = await this.rfqModel.create(rfqData);
    return { rfq: stripMongo<RFQ>(doc) };
  }

  @Get('my')
  async myRfqs(@CurrentUser() auth: AuthPayload) {
    const docs = await this.rfqModel
      .find({ buyerId: auth.userId })
      .sort({ updatedAt: -1 })
      .lean();
    return { rfqs: docs.map((r) => stripMongo<RFQ>(r)) };
  }

  @Post(':id/accept')
  @HttpCode(200)
  async accept(@Param('id') id: string, @CurrentUser() auth: AuthPayload) {
    const rfq = await this.rfqModel.findOne({ id, buyerId: auth.userId });
    if (!rfq) {
      throw new NotFoundException('Quote request not found.');
    }
    if (rfq.status !== 'quoted' || !rfq.supplierQuote || !rfq.supplierId) {
      throw new BadRequestException('This RFQ does not have an active supplier quote yet.');
    }

    const now = new Date().toISOString();
    rfq.status = 'accepted';
    rfq.updatedAt = now;
    await rfq.save();

    const product = rfq.productId
      ? await this.productModel.findOne({ id: rfq.productId }).lean()
      : null;
    const deliveryFee =
      rfq.supplierQuote.deliveryFeeKes ?? getDeliveryFeeForZone(rfq.deliveryZone);
    const subtotal = rfq.supplierQuote.offeredUnitPriceKes * rfq.quantity;

    const orderData: Order = {
      id: `ord-${randomUUID().slice(0, 8)}`,
      orderNumber: `SUQ-${Math.floor(100000 + Math.random() * 900000)}`,
      checkoutGroupId: `RFQ-${rfq.rfqNumber}`,
      buyerId: rfq.buyerId,
      buyerName: rfq.buyerName,
      buyerPhone: rfq.buyerPhone,
      supplierId: rfq.supplierId,
      supplierName: rfq.supplierName || 'Suuqly Supplier',
      items: [
        {
          productId: rfq.productId || 'custom-rfq',
          title: `${rfq.productTitle} (Accepted RFQ ${rfq.rfqNumber})`,
          image: product?.images[0] || DEFAULT_PRODUCT_IMAGE,
          unit: rfq.unit,
          quantity: rfq.quantity,
          unitPriceKes: rfq.supplierQuote.offeredUnitPriceKes,
          lineTotalKes: subtotal,
        },
      ],
      subtotalKes: subtotal,
      deliveryFeeKes: deliveryFee,
      totalKes: subtotal + deliveryFee,
      deliveryZone: rfq.deliveryZone,
      deliveryAddress: `${rfq.deliveryZone} (Confirmed via ${rfq.rfqNumber})`,
      paymentMethod: 'cod',
      paymentStatus: 'pending',
      status: 'Confirmed',
      timeline: [
        {
          status: 'Pending',
          timestamp: now,
          note: `Converted from accepted ${rfq.rfqNumber}`,
        },
        {
          status: 'Confirmed',
          timestamp: now,
          note: `Agreed unit price: KES ${rfq.supplierQuote.offeredUnitPriceKes.toLocaleString()}`,
        },
      ],
      createdAt: now,
    };

    const orderDoc = await this.orderModel.create(orderData);
    return {
      rfq: stripMongo<RFQ>(rfq),
      order: stripMongo<Order>(orderDoc),
    };
  }
}
