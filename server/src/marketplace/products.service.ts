import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { FilterQuery, Model, SortOrder } from 'mongoose';
import {
  ProductEntity,
  ReviewEntity,
  stripMongo,
  SupplierEntity,
  UserEntity,
} from '../schemas';
import { Product, Review, Supplier } from '../types';

export interface ProductQueryParams {
  page?: string | number;
  limit?: string | number;
  category?: string;
  search?: string;
  q?: string;
  neighborhood?: string;
  supplierId?: string;
  verifiedOnly?: string;
  minPrice?: string | number;
  maxPrice?: string | number;
  sort?: string;
}

export interface PaginatedProductsResult {
  products: Array<
    Product & {
      supplier: {
        id: string;
        name: string;
        verified: boolean;
        neighborhood: string;
        yearsInBusiness: number;
        responseRate: number;
        rating: number;
        isOpen: boolean;
      } | null;
    }
  >;
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

@Injectable()
export class ProductsService {
  constructor(
    @InjectModel(ProductEntity.name) private readonly productModel: Model<ProductEntity>,
    @InjectModel(SupplierEntity.name) private readonly supplierModel: Model<SupplierEntity>,
    @InjectModel(ReviewEntity.name) private readonly reviewModel: Model<ReviewEntity>,
    @InjectModel(UserEntity.name) private readonly userModel: Model<UserEntity>
  ) {}

  async listProducts(queryParams: ProductQueryParams = {}): Promise<PaginatedProductsResult> {
    const rawPage = Number(queryParams.page);
    const rawLimit = Number(queryParams.limit);
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
    const limit =
      Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(100, Math.floor(rawLimit)) : 24;
    const skip = (page - 1) * limit;

    const category = (queryParams.category || '').trim();
    const neighborhood = (queryParams.neighborhood || '').trim();
    const supplierId = (queryParams.supplierId || '').trim();
    const verifiedOnly = String(queryParams.verifiedOnly || '').trim() === 'true';
    const searchTerm = (queryParams.search || queryParams.q || '').trim();
    const sortKey = (queryParams.sort || 'featured').trim();

    // 1. Filter eligible suppliers directly in MongoDB
    const supplierFilter: FilterQuery<SupplierEntity> = {};
    if (supplierId) {
      supplierFilter.id = supplierId;
    } else {
      supplierFilter.isOpen = true;
    }
    if (neighborhood) {
      supplierFilter.neighborhood = neighborhood;
    }
    if (verifiedOnly) {
      supplierFilter.verified = true;
    }

    const supplierDocs = await this.supplierModel.find(supplierFilter).lean();
    const suppliers = supplierDocs.map((s) => stripMongo<Supplier>(s));
    const supplierMap = new Map(suppliers.map((s) => [s.id, s]));

    if (suppliers.length === 0) {
      return { products: [], total: 0, page, limit, totalPages: 1 };
    }

    const allowedSupplierIds = suppliers.map((s) => s.id);

    // 2. Build MongoDB product query filter
    const productFilter: FilterQuery<ProductEntity> = {
      status: 'active',
      supplierId: { $in: allowedSupplierIds },
    };

    if (category) {
      productFilter.category = category;
    }

    const hasMin = queryParams.minPrice !== undefined && String(queryParams.minPrice).trim() !== '';
    const hasMax = queryParams.maxPrice !== undefined && String(queryParams.maxPrice).trim() !== '';
    if (hasMin || hasMax) {
      const priceRange: Record<string, number> = {};
      if (hasMin && Number.isFinite(Number(queryParams.minPrice))) {
        priceRange.$gte = Number(queryParams.minPrice);
      }
      if (hasMax && Number.isFinite(Number(queryParams.maxPrice))) {
        priceRange.$lte = Number(queryParams.maxPrice);
      }
      if (Object.keys(priceRange).length > 0) {
        productFilter.unitPriceKes = priceRange;
      }
    }

    if (searchTerm) {
      const regex = new RegExp(escapeRegex(searchTerm), 'i');
      const matchingSupplierIds = suppliers
        .filter((s) => regex.test(s.name) || regex.test(s.neighborhood))
        .map((s) => s.id);

      const orClauses: FilterQuery<ProductEntity>[] = [
        { title: regex },
        { description: regex },
        { category: regex },
      ];
      if (matchingSupplierIds.length > 0) {
        orClauses.push({ supplierId: { $in: matchingSupplierIds } });
      }
      productFilter.$or = orClauses;
    }

    // 3. Build MongoDB sort specification
    let sortSpec: Record<string, SortOrder>;
    if (sortKey === 'price-asc') sortSpec = { unitPriceKes: 1 };
    else if (sortKey === 'price-desc') sortSpec = { unitPriceKes: -1 };
    else if (sortKey === 'rating') sortSpec = { rating: -1 };
    else if (sortKey === 'sold') sortSpec = { soldCount: -1 };
    else sortSpec = { featured: -1, soldCount: -1 };

    // 4. Execute paginated query + total count directly in MongoDB
    const [productDocs, total] = await Promise.all([
      this.productModel.find(productFilter).sort(sortSpec).skip(skip).limit(limit).lean(),
      this.productModel.countDocuments(productFilter),
    ]);

    const products = productDocs.map((doc) => {
      const p = stripMongo<Product>(doc);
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

    return {
      products,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async getProductByIdOrSlug(id: string) {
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

  async addReview(
    productId: string,
    userId: string,
    body: { rating?: number; comment?: string }
  ) {
    const product = await this.productModel.findOne({ id: productId });
    if (!product) {
      throw new NotFoundException('Product not found');
    }
    const user = await this.userModel.findOne({ id: userId }).lean();
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (!body.comment || !body.comment.trim()) {
      throw new BadRequestException('Review comment is required.');
    }
    const numericRating = Math.min(5, Math.max(1, Number(body.rating || 5)));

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

  async listSuppliers(queryParams: Record<string, string> = {}) {
    const { q = '', search = '', category = '', neighborhood = '', verifiedOnly = '' } = queryParams;
    const term = (search || q).trim();

    const filter: FilterQuery<SupplierEntity> = { verificationStatus: { $ne: 'rejected' } };
    if (category) filter.category = category;
    if (neighborhood) filter.neighborhood = neighborhood;
    if (verifiedOnly === 'true') filter.verified = true;
    if (term) {
      const regex = new RegExp(escapeRegex(term), 'i');
      filter.$or = [{ name: regex }, { tagline: regex }, { neighborhood: regex }, { category: regex }];
    }

    const [supplierDocs, productCounts] = await Promise.all([
      this.supplierModel.find(filter).lean(),
      this.productModel.aggregate<{ _id: string; count: number }>([
        { $match: { status: 'active' } },
        { $group: { _id: '$supplierId', count: { $sum: 1 } } },
      ]),
    ]);

    const countMap = new Map(productCounts.map((c) => [c._id, c.count]));

    const suppliers = supplierDocs.map((s) => {
      const sup = stripMongo<Supplier>(s);
      return {
        ...sup,
        productCount: countMap.get(sup.id) || 0,
      };
    });

    return { suppliers };
  }

  async getSupplierByIdOrSlug(id: string) {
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
