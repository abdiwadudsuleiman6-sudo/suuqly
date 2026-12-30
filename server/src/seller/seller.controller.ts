import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { Model } from 'mongoose';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthPayload, CurrentUser, JwtAuthGuard, Roles, RolesGuard } from '../common/auth.guard';
import {
  OrderEntity,
  ProductEntity,
  RfqEntity,
  stripMongo,
  SupplierEntity,
} from '../schemas';
import {
  CategorySlug,
  GarissaZone,
  Order,
  OrderStatus,
  PriceTier,
  Product,
  RFQ,
  Supplier,
} from '../types';
import { DEFAULT_PRODUCT_IMAGE, slugify } from '../utils/pricing';

@ApiTags('Seller')
@ApiBearerAuth()
@Controller('seller')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('seller', 'admin')
export class SellerController {
  constructor(
    @InjectModel(SupplierEntity.name) private readonly supplierModel: Model<SupplierEntity>,
    @InjectModel(ProductEntity.name) private readonly productModel: Model<ProductEntity>,
    @InjectModel(OrderEntity.name) private readonly orderModel: Model<OrderEntity>,
    @InjectModel(RfqEntity.name) private readonly rfqModel: Model<RfqEntity>
  ) {}

  @Get('dashboard')
  async dashboard(@CurrentUser() auth: AuthPayload) {
    const businessId = auth.businessId;
    if (!businessId) {
      throw new BadRequestException('No business storefront linked to this account.');
    }

    const supplierDoc = await this.supplierModel.findOne({ id: businessId }).lean();
    if (!supplierDoc) {
      throw new NotFoundException('Supplier storefront not found.');
    }

    const [products, orders, rfqs] = await Promise.all([
      this.productModel.find({ supplierId: businessId }).lean(),
      this.orderModel.find({ supplierId: businessId }).lean(),
      this.rfqModel
        .find({
          $or: [{ supplierId: businessId }, { supplierId: { $exists: false }, status: 'pending' }, { supplierId: null, status: 'pending' }],
        })
        .lean(),
    ]);

    const totalRevenueKes = orders
      .filter((o) => o.status !== 'Cancelled')
      .reduce((sum, o) => sum + o.totalKes, 0);
    const paidRevenueKes = orders
      .filter((o) => o.paymentStatus === 'paid')
      .reduce((sum, o) => sum + o.totalKes, 0);

    return {
      supplier: stripMongo<Supplier>(supplierDoc),
      kpis: {
        totalRevenueKes,
        paidRevenueKes,
        totalOrders: orders.length,
        pendingOrders: orders.filter((o) => o.status === 'Pending' || o.status === 'Confirmed')
          .length,
        activeProducts: products.filter((p) => p.status === 'active').length,
        pendingRfqs: rfqs.filter((r) => r.status === 'pending').length,
      },
    };
  }

  @Put('profile')
  async updateProfile(
    @CurrentUser() auth: AuthPayload,
    @Body()
    body: {
      name?: string;
      tagline?: string;
      description?: string;
      neighborhood?: GarissaZone;
      address?: string;
      phone?: string;
      openingHours?: string;
      isOpen?: boolean;
      logoUrl?: string;
    }
  ) {
    const supplier = await this.supplierModel.findOne({ id: auth.businessId });
    if (!supplier) {
      throw new NotFoundException('Supplier storefront not found.');
    }

    if (typeof body.name === 'string' && body.name.trim()) supplier.name = body.name.trim();
    if (typeof body.tagline === 'string') supplier.tagline = body.tagline.trim();
    if (typeof body.description === 'string') supplier.description = body.description.trim();
    if (body.neighborhood) supplier.neighborhood = body.neighborhood;
    if (typeof body.address === 'string') supplier.address = body.address.trim();
    if (typeof body.phone === 'string') supplier.phone = body.phone.trim();
    if (typeof body.openingHours === 'string') supplier.openingHours = body.openingHours.trim();
    if (typeof body.isOpen === 'boolean') supplier.isOpen = body.isOpen;
    if (typeof body.logoUrl === 'string' && body.logoUrl.trim()) supplier.logoUrl = body.logoUrl.trim();

    await supplier.save();
    return { supplier: stripMongo<Supplier>(supplier) };
  }

  @Get('products')
  async listProducts(@CurrentUser() auth: AuthPayload) {
    const docs = await this.productModel.find({ supplierId: auth.businessId }).lean();
    return { products: docs.map((p) => stripMongo<Product>(p)) };
  }

  @Post('products')
  async createProduct(
    @CurrentUser() auth: AuthPayload,
    @Body()
    body: {
      title?: string;
      description?: string;
      category?: CategorySlug;
      unit?: string;
      unitPriceKes?: number;
      priceTiers?: PriceTier[];
      moq?: number;
      stock?: number;
      images?: string[];
      specs?: Record<string, string>;
    }
  ) {
    const businessId = auth.businessId;
    if (!businessId) {
      throw new BadRequestException('No supplier storefront linked.');
    }
    const {
      title,
      description,
      category,
      unit = 'pcs',
      unitPriceKes,
      priceTiers = [],
      moq = 1,
      stock = 10,
      images = [],
      specs = {},
    } = body;

    if (!title || !category || !unitPriceKes) {
      throw new BadRequestException('Title, category, and KES unit price are required.');
    }

    const now = new Date().toISOString();
    const id = `prod-${randomUUID().slice(0, 8)}`;
    const cleanedTiers =
      Array.isArray(priceTiers) && priceTiers.length > 0
        ? priceTiers
        : [{ minQty: Math.max(1, Number(moq)), maxQty: null, priceKes: Number(unitPriceKes) }];

    const productData: Product = {
      id,
      supplierId: businessId,
      title: title.trim(),
      slug: `${slugify(title)}-${id.slice(-4)}`,
      description: (description || '').trim() || `${title.trim()} supplied directly in Garissa.`,
      category,
      unit: unit.trim(),
      unitPriceKes: Number(unitPriceKes),
      priceTiers: cleanedTiers,
      moq: Math.max(1, Number(moq)),
      stock: Math.max(0, Number(stock)),
      images:
        Array.isArray(images) && images.length > 0 ? images : [DEFAULT_PRODUCT_IMAGE],
      featured: false,
      tradeAssurance: true,
      status: 'active',
      rating: 5.0,
      reviewCount: 0,
      soldCount: 0,
      specs,
      createdAt: now,
    };

    const doc = await this.productModel.create(productData);
    return { product: stripMongo<Product>(doc) };
  }

  @Put('products/:id')
  async updateProduct(
    @Param('id') id: string,
    @CurrentUser() auth: AuthPayload,
    @Body() body: Partial<Product>
  ) {
    const product = await this.productModel.findOne({ id, supplierId: auth.businessId });
    if (!product) {
      throw new NotFoundException('Product not found in your catalog.');
    }

    if (typeof body.title === 'string' && body.title.trim()) product.title = body.title.trim();
    if (typeof body.description === 'string') product.description = body.description.trim();
    if (body.category) product.category = body.category;
    if (typeof body.unit === 'string' && body.unit.trim()) product.unit = body.unit.trim();
    if (body.unitPriceKes !== undefined) product.unitPriceKes = Number(body.unitPriceKes);
    if (Array.isArray(body.priceTiers) && body.priceTiers.length > 0) {
      product.priceTiers = body.priceTiers;
    }
    if (body.moq !== undefined) product.moq = Math.max(1, Number(body.moq));
    if (body.stock !== undefined) product.stock = Math.max(0, Number(body.stock));
    if (Array.isArray(body.images) && body.images.length > 0) product.images = body.images;
    if (body.specs && typeof body.specs === 'object') product.specs = body.specs;
    if (body.status === 'active' || body.status === 'archived') product.status = body.status;

    await product.save();
    return { product: stripMongo<Product>(product) };
  }

  @Delete('products/:id')
  async deleteProduct(@Param('id') id: string, @CurrentUser() auth: AuthPayload) {
    const deleted = await this.productModel.findOneAndDelete({ id, supplierId: auth.businessId });
    if (!deleted) {
      throw new NotFoundException('Product not found in your catalog.');
    }
    return { deleted: true };
  }

  @Get('orders')
  async listOrders(@CurrentUser() auth: AuthPayload) {
    const docs = await this.orderModel
      .find({ supplierId: auth.businessId })
      .sort({ createdAt: -1 })
      .lean();
    return { orders: docs.map((o) => stripMongo<Order>(o)) };
  }

  @Patch('orders/:id/status')
  async updateOrderStatus(
    @Param('id') id: string,
    @CurrentUser() auth: AuthPayload,
    @Body() body: { status?: OrderStatus; note?: string }
  ) {
    const order = await this.orderModel.findOne({ id, supplierId: auth.businessId });
    if (!order) {
      throw new NotFoundException('Order not found for your business.');
    }
    const validStatuses: OrderStatus[] = [
      'Pending',
      'Confirmed',
      'Dispatched',
      'Delivered',
      'Cancelled',
    ];
    if (!body.status || !validStatuses.includes(body.status)) {
      throw new BadRequestException('Invalid order status.');
    }
    const now = new Date().toISOString();
    order.status = body.status;
    if (body.status === 'Delivered' && order.paymentMethod === 'cod') {
      order.paymentStatus = 'paid';
    }
    order.timeline.push({
      status: body.status,
      timestamp: now,
      note: body.note?.trim() || `Order marked as ${body.status} by ${order.supplierName}`,
    });
    await order.save();
    return { order: stripMongo<Order>(order) };
  }

  @Get('rfqs')
  async listRfqs(@CurrentUser() auth: AuthPayload) {
    const businessId = auth.businessId;
    const docs = await this.rfqModel
      .find({
        $or: [{ supplierId: businessId }, { supplierId: { $exists: false } }, { supplierId: null }],
      })
      .sort({ createdAt: -1 })
      .lean();
    return { rfqs: docs.map((r) => stripMongo<RFQ>(r)) };
  }

  @Post('rfqs/:id/quote')
  async quoteRfq(
    @Param('id') id: string,
    @CurrentUser() auth: AuthPayload,
    @Body()
    body: {
      offeredUnitPriceKes?: number;
      deliveryFeeKes?: number;
      leadTime?: string;
      message?: string;
    }
  ) {
    const businessId = auth.businessId;
    const [supplier, rfq] = await Promise.all([
      this.supplierModel.findOne({ id: businessId }).lean(),
      this.rfqModel.findOne({
        id,
        $or: [{ supplierId: businessId }, { supplierId: { $exists: false } }, { supplierId: null }],
      }),
    ]);

    if (!rfq || !supplier) {
      throw new NotFoundException('RFQ not found.');
    }
    if (!body.offeredUnitPriceKes || Number(body.offeredUnitPriceKes) <= 0) {
      throw new BadRequestException('Valid KES unit quote price is required.');
    }

    const now = new Date().toISOString();
    const unitPrice = Number(body.offeredUnitPriceKes);
    const delivery = Math.max(0, Number(body.deliveryFeeKes || 0));

    rfq.supplierId = supplier.id;
    rfq.supplierName = supplier.name;
    rfq.status = 'quoted';
    rfq.updatedAt = now;
    rfq.supplierQuote = {
      offeredUnitPriceKes: unitPrice,
      deliveryFeeKes: delivery,
      totalPriceKes: unitPrice * rfq.quantity + delivery,
      leadTime: body.leadTime?.trim() || 'Same-day / Next-day Garissa dispatch',
      message: body.message?.trim() || `Official quote from ${supplier.name}`,
      quotedAt: now,
    };

    await rfq.save();
    return { rfq: stripMongo<RFQ>(rfq) };
  }
}
