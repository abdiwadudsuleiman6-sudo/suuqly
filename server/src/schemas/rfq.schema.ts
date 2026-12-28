import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { GarissaZone, SupplierQuoteOffer } from '../types';

export type RfqDocument = HydratedDocument<RfqEntity>;

@Schema({ _id: false })
export class SupplierQuoteSubdoc implements SupplierQuoteOffer {
  @Prop({ required: true })
  offeredUnitPriceKes: number;

  @Prop({ required: true })
  totalPriceKes: number;

  @Prop({ required: true })
  deliveryFeeKes: number;

  @Prop({ required: true })
  leadTime: string;

  @Prop({ required: true })
  message: string;

  @Prop({ required: true })
  quotedAt: string;
}

const SupplierQuoteSubdocSchema = SchemaFactory.createForClass(SupplierQuoteSubdoc);

@Schema({
  collection: 'rfqs',
  versionKey: false,
  toJSON: {
    virtuals: false,
    transform: (_doc, ret: Record<string, unknown>) => {
      delete ret._id;
      return ret;
    },
  },
})
export class RfqEntity {
  @Prop({ required: true, unique: true, index: true })
  id: string;

  @Prop({ required: true, unique: true })
  rfqNumber: string;

  @Prop({ required: false })
  productId?: string;

  @Prop({ required: true })
  productTitle: string;

  @Prop({ required: false, index: true })
  supplierId?: string;

  @Prop({ required: false })
  supplierName?: string;

  @Prop({ required: true, index: true })
  buyerId: string;

  @Prop({ required: true })
  buyerName: string;

  @Prop({ required: true })
  buyerPhone: string;

  @Prop({ required: true })
  buyerEmail: string;

  @Prop({ required: true })
  quantity: number;

  @Prop({ required: true })
  unit: string;

  @Prop({ required: false })
  targetPriceKes?: number;

  @Prop({ type: String, required: true })
  deliveryZone: GarissaZone;

  @Prop({ default: '' })
  notes: string;

  @Prop({
    type: String,
    required: true,
    enum: ['pending', 'quoted', 'accepted', 'declined'],
    default: 'pending',
  })
  status: 'pending' | 'quoted' | 'accepted' | 'declined';

  @Prop({ type: SupplierQuoteSubdocSchema, required: false })
  supplierQuote?: SupplierQuoteOffer;

  @Prop({ required: true })
  createdAt: string;

  @Prop({ required: true })
  updatedAt: string;
}

export const RfqSchema = SchemaFactory.createForClass(RfqEntity);
