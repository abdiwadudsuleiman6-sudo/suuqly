import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { CategorySlug, GarissaZone } from '../types';

export type SupplierDocument = HydratedDocument<SupplierEntity>;

@Schema({
  collection: 'suppliers',
  versionKey: false,
  toJSON: {
    virtuals: false,
    transform: (_doc, ret: Record<string, unknown>) => {
      delete ret._id;
      return ret;
    },
  },
})
export class SupplierEntity {
  @Prop({ required: true, unique: true, index: true })
  id: string;

  @Prop({ required: true, index: true })
  ownerId: string;

  @Prop({ required: true })
  name: string;

  @Prop({ required: true, unique: true, index: true })
  slug: string;

  @Prop({ default: '' })
  tagline: string;

  @Prop({ default: '' })
  description: string;

  @Prop({ type: String, required: true })
  category: CategorySlug;

  @Prop({ type: String, required: true })
  neighborhood: GarissaZone;

  @Prop({ default: '' })
  address: string;

  @Prop({ required: true })
  phone: string;

  @Prop({ required: true })
  email: string;

  @Prop({ default: 'Mon–Sat 8:00 AM – 6:30 PM' })
  openingHours: string;

  @Prop({ default: true })
  isOpen: boolean;

  @Prop({ default: false })
  verified: boolean;

  @Prop({ type: String, required: true, enum: ['pending', 'verified', 'rejected'], default: 'pending' })
  verificationStatus: 'pending' | 'verified' | 'rejected';

  @Prop({ default: 5.0 })
  rating: number;

  @Prop({ default: 0 })
  reviewCount: number;

  @Prop({ default: 1 })
  yearsInBusiness: number;

  @Prop({ default: 100 })
  responseRate: number;

  @Prop({ default: '' })
  logoUrl: string;

  @Prop({ default: '' })
  bannerUrl: string;

  @Prop({ required: true })
  createdAt: string;
}

export const SupplierSchema = SchemaFactory.createForClass(SupplierEntity);
