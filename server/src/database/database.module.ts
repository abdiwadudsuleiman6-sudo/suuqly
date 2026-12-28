import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  ComplaintEntity,
  ComplaintSchema,
  MpesaTransactionEntity,
  MpesaTransactionSchema,
  OrderEntity,
  OrderSchema,
  ProductEntity,
  ProductSchema,
  ReviewEntity,
  ReviewSchema,
  RfqEntity,
  RfqSchema,
  SupplierEntity,
  SupplierSchema,
  UserEntity,
  UserSchema,
} from '../schemas';
import { SeedService } from './seed.service';

const MODEL_DEFINITIONS = [
  { name: UserEntity.name, schema: UserSchema },
  { name: SupplierEntity.name, schema: SupplierSchema },
  { name: ProductEntity.name, schema: ProductSchema },
  { name: ReviewEntity.name, schema: ReviewSchema },
  { name: RfqEntity.name, schema: RfqSchema },
  { name: OrderEntity.name, schema: OrderSchema },
  { name: MpesaTransactionEntity.name, schema: MpesaTransactionSchema },
  { name: ComplaintEntity.name, schema: ComplaintSchema },
];

@Global()
@Module({
  imports: [MongooseModule.forFeature(MODEL_DEFINITIONS)],
  providers: [SeedService],
  exports: [MongooseModule, SeedService],
})
export class DatabaseModule {}
