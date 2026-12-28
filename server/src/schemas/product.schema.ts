import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { CategorySlug, PriceTier } from '../types';

export type ProductDocument = HydratedDocument<ProductEntity>;

@Schema({ _id: false })
export class PriceTierSubdoc implements PriceTier {
  @Prop({ required: true })
  minQty: number;

  @Prop({ type: Number, default: null })
  maxQty: number | null;

  @Prop({ required: true })
  priceKes: number;
}

const PriceTierSubdocSchema = SchemaFactory.createForClass(PriceTierSubdoc);

@Schema({
  collection: 'products',
  versionKey: false,
  toJSON: {
    virtuals: false,
    transform: (_doc, ret: Record<string, unknown>) => {
      delete ret._id;
      return ret;
    },
  },
})
export class ProductEntity {
  @Prop({ required: true, unique: true, index: true })
  id: string;

  @Prop({ required: true, index: true })
  supplierId: string;

  @Prop({ required: true })
  title: string;

  @Prop({ required: true, unique: true, index: true })
  slug: string;

  @Prop({ default: '' })
  description: string;

  @Prop({ type: String, required: true, index: true })
  category: CategorySlug;

  @Prop({ required: true, default: 'pcs' })
  unit: string;

  @Prop({ required: true })
  unitPriceKes: number;

  @Prop({ type: [PriceTierSubdocSchema], default: [] })
  priceTiers: PriceTier[];

  @Prop({ default: 1 })
  moq: number;

  @Prop({ default: 0 })
  stock: number;

  @Prop({ type: [String], default: [] })
  images: string[];

  @Prop({ default: false })
  featured: boolean;

  @Prop({ default: true })
  tradeAssurance: boolean;

  @Prop({ type: String, required: true, enum: ['active', 'flagged', 'archived'], default: 'active', index: true })
  status: 'active' | 'flagged' | 'archived';

  @Prop({ default: 5.0 })
  rating: number;

  @Prop({ default: 0 })
  reviewCount: number;

  @Prop({ default: 0 })
  soldCount: number;

  @Prop({ type: Object, default: {} })
  specs: Record<string, string>;

  @Prop({ required: true })
  createdAt: string;
}

export const ProductSchema = SchemaFactory.createForClass(ProductEntity);
