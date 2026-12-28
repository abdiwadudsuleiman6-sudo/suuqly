import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  ComplaintEntity,
  OrderEntity,
  ProductEntity,
  ReviewEntity,
  RfqEntity,
  SupplierEntity,
  UserEntity,
} from '../schemas';
import { createSeedData } from './seed-data';

@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    @InjectModel(UserEntity.name) private readonly userModel: Model<UserEntity>,
    @InjectModel(SupplierEntity.name) private readonly supplierModel: Model<SupplierEntity>,
    @InjectModel(ProductEntity.name) private readonly productModel: Model<ProductEntity>,
    @InjectModel(ReviewEntity.name) private readonly reviewModel: Model<ReviewEntity>,
    @InjectModel(RfqEntity.name) private readonly rfqModel: Model<RfqEntity>,
    @InjectModel(OrderEntity.name) private readonly orderModel: Model<OrderEntity>,
    @InjectModel(ComplaintEntity.name) private readonly complaintModel: Model<ComplaintEntity>
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (process.env.SKIP_SEED === 'true') {
      return;
    }
    const [userCount, productCount] = await Promise.all([
      this.userModel.estimatedDocumentCount(),
      this.productModel.estimatedDocumentCount(),
    ]);

    if (userCount > 0 && productCount > 0) {
      this.logger.log(
        `MongoDB ready (${userCount} users, ${productCount} products). Skipping auto-seed.`
      );
      return;
    }

    const seed = createSeedData();
    await Promise.all([
      userCount === 0 ? this.userModel.insertMany(seed.users) : Promise.resolve(),
      this.supplierModel.estimatedDocumentCount().then((c) =>
        c === 0 ? this.supplierModel.insertMany(seed.suppliers) : undefined
      ),
      productCount === 0 ? this.productModel.insertMany(seed.products) : Promise.resolve(),
      this.reviewModel.estimatedDocumentCount().then((c) =>
        c === 0 ? this.reviewModel.insertMany(seed.reviews) : undefined
      ),
      this.rfqModel.estimatedDocumentCount().then((c) =>
        c === 0 ? this.rfqModel.insertMany(seed.rfqs) : undefined
      ),
      this.orderModel.estimatedDocumentCount().then((c) =>
        c === 0 ? this.orderModel.insertMany(seed.orders) : undefined
      ),
      this.complaintModel.estimatedDocumentCount().then((c) =>
        c === 0 ? this.complaintModel.insertMany(seed.complaints) : undefined
      ),
    ]);

    this.logger.log(
      `Auto-seeded MongoDB with ${seed.suppliers.length} Garissa suppliers, ${seed.products.length} products, and ${seed.users.length} accounts.`
    );
  }
}
