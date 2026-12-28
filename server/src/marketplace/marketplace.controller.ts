import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { Model } from 'mongoose';
import { AuthPayload, CurrentUser, JwtAuthGuard } from '../common/auth.guard';
import { MpesaService } from '../mpesa/mpesa.service';
import {
  ProductEntity,
  ReviewEntity,
  stripMongo,
  SupplierEntity,
  UserEntity,
} from '../schemas';
import { Product, Review, Supplier } from '../types';

@Controller()
export class MarketplaceController {
  constructor(
    @InjectModel(ProductEntity.name) private readonly productModel: Model<ProductEntity>,
    @InjectModel(SupplierEntity.name) private readonly supplierModel: Model<SupplierEntity>,
    @InjectModel(ReviewEntity.name) private readonly reviewModel: Model<ReviewEntity>,
    @InjectModel(UserEntity.name) private readonly userModel: Model<UserEntity>,
    private readonly mpesaService: MpesaService
  ) {}

  @Get('health')
  health() {
    return {
      ok: true,
      service: 'Suuqly API (NestJS + MongoDB)',
      currency: 'KES',
      mpesa: this.mpesaService.getMpesaModeInfo(),
      timestamp: new Date().toISOString(),
    };
  }

  @Get('products')
  async listProducts(@Query() queryParams: Record<string, string>) {
    const {
      q = '',
      category = '',
      neighborhood = '',
      supplierId = '',
      verifiedOnly = '',
      minPrice = '',
      maxPrice = '',
      sort = 'featured',
    } = queryParams;

    const [productDocs, supplierDocs] = await Promise.all([
      this.productModel.find({ status: 'active' }).lean(),
      this.supplierModel.find().lean(),
    ]);

    const suppliers = supplierDocs.map((s) => stripMongo<Supplier>(s));
    const supplierMap = new Map(suppliers.map((s) => [s.id, s]));
    const query = q.trim().toLowerCase();

    const list = productDocs
      .map((p) => stripMongo<Product>(p))
      .filter((p) => {
        const sup = supplierMap.get(p.supplierId);
        if (!sup || (!sup.isOpen && !supplierId)) return false;
        if (category && p.category !== category) return false;
        if (supplierId && p.supplierId !== supplierId) return false;
        if (neighborhood && sup.neighborhood !== neighborhood) return false;
        if (verifiedOnly === 'true' && !sup.verified) return false;
        if (minPrice && p.unitPriceKes < Number(minPrice)) return false;
        if (maxPrice && p.unitPriceKes > Number(maxPrice)) return false;
        if (query) {
          const hay = `${p.title} ${p.description} ${p.category} ${sup.name} ${sup.neighborhood}`.toLowerCase();
          if (!hay.includes(query)) return false;
        }
        return true;
      });

    if (sort === 'price-asc') list.sort((a, b) => a.unitPriceKes - b.unitPriceKes);
    else if (sort === 'price-desc') list.sort((a, b) => b.unitPriceKes - a.unitPriceKes);
    else if (sort === 'rating') list.sort((a, b) => b.rating - a.rating);
    else if (sort === 'sold') list.sort((a, b) => b.soldCount - a.soldCount);
    else list.sort((a, b) => Number(b.featured) - Number(a.featured) || b.soldCount - a.soldCount);

    const enriched = list.map((p) => {
      const sup = supplierMap.get(p.supplierId);
      return {
        ...p,
        supplier: sup
          ? {
              id: sup.id,
              name: sup.name,
              verified: sup.verified,
              neighborhood: sup.neighborhood,
              yearsInBusiness: sup.yearsInBusiness,
              responseRate: sup.responseRate,
              rating: sup.rating,
              isOpen: sup.isOpen,
            }
          : null,
      };
    });

    return { products: enriched, total: enriched.length };
  }

  @Get('products/:id')
  async getProduct(@Param('id') id: string) {
    const productDoc = await this.productModel
      .findOne({ $or: [{ id }, { slug: id }] })
      .lean();
    if (!productDoc) {
      throw new NotFoundException('Product not found');
    }
    const product = stripMongo<Product>(productDoc);
    const [supplierDoc, reviewDocs] = await Promise.all([
      this.supplierModel.findOne({ id: product.supplierId }).lean(),
      this.reviewModel.find({ productId: product.id }).sort({ createdAt: -1 }).lean(),
    ]);
    return {
      product,
      supplier: supplierDoc ? stripMongo<Supplier>(supplierDoc) : null,
      reviews: reviewDocs.map((r) => stripMongo<Review>(r)),
    };
  }

  @Post('products/:id/reviews')
  @UseGuards(JwtAuthGuard)
  async addReview(
    @Param('id') productId: string,
    @CurrentUser() auth: AuthPayload,
    @Body() body: { rating?: number; comment?: string }
  ) {
    const product = await this.productModel.findOne({ id: productId });
    if (!product) {
      throw new NotFoundException('Product not found');
    }
    const user = await this.userModel.findOne({ id: auth.userId }).lean();
    if (!user) {
      throw new NotFoundException('User not found');
    }
    const numericRating = Math.min(5, Math.max(1, Number(body.rating || 5)));
    if (!body.comment || !body.comment.trim()) {
      throw new BadRequestException('Review comment is required.');
    }

    const reviewData: Review = {
      id: `rev-${randomUUID().slice(0, 8)}`,
      productId: product.id,
      userId: user.id,
      userName: user.name,
      rating: numericRating,
      comment: body.comment.trim(),
      createdAt: new Date().toISOString(),
    };

    await this.reviewModel.create(reviewData);

    const allReviews = await this.reviewModel.find({ productId: product.id }).lean();
    product.reviewCount = allReviews.length;
    product.rating = Number(
      (allReviews.reduce((sum, r) => sum + r.rating, 0) / allReviews.length).toFixed(1)
    );
    await product.save();

    await this.supplierModel.updateOne(
      { id: product.supplierId },
      { $inc: { reviewCount: 1 } }
    );

    return { review: reviewData, product: stripMongo<Product>(product) };
  }

  @Get('suppliers')
  async listSuppliers(@Query() queryParams: Record<string, string>) {
    const { q = '', category = '', neighborhood = '', verifiedOnly = '' } = queryParams;
    const query = q.trim().toLowerCase();

    const [supplierDocs, productCounts] = await Promise.all([
      this.supplierModel.find({ verificationStatus: { $ne: 'rejected' } }).lean(),
      this.productModel.aggregate<{ _id: string; count: number }>([
        { $match: { status: 'active' } },
        { $group: { _id: '$supplierId', count: { $sum: 1 } } },
      ]),
    ]);

    const countMap = new Map(productCounts.map((c) => [c._id, c.count]));

    const suppliers = supplierDocs
      .map((s) => stripMongo<Supplier>(s))
      .filter((s) => {
        if (category && s.category !== category) return false;
        if (neighborhood && s.neighborhood !== neighborhood) return false;
        if (verifiedOnly === 'true' && !s.verified) return false;
        if (query) {
          const hay = `${s.name} ${s.tagline} ${s.neighborhood} ${s.category}`.toLowerCase();
          if (!hay.includes(query)) return false;
        }
        return true;
      })
      .map((s) => ({
        ...s,
        productCount: countMap.get(s.id) || 0,
      }));

    return { suppliers };
  }

  @Get('suppliers/:id')
  async getSupplier(@Param('id') id: string) {
    const supplierDoc = await this.supplierModel
      .findOne({ $or: [{ id }, { slug: id }] })
      .lean();
    if (!supplierDoc) {
      throw new NotFoundException('Supplier not found');
    }
    const supplier = stripMongo<Supplier>(supplierDoc);
    const productDocs = await this.productModel
      .find({ supplierId: supplier.id, status: 'active' })
      .lean();
    return {
      supplier,
      products: productDocs.map((p) => stripMongo<Product>(p)),
    };
  }
}
