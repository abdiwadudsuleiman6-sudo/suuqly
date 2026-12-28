import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import {
  GarissaZone,
  OrderItem,
  OrderStatus,
  OrderTimelineEntry,
  PaymentMethod,
  PaymentStatus,
} from '../types';

export type OrderDocument = HydratedDocument<OrderEntity>;

@Schema({ _id: false })
export class OrderItemSubdoc implements OrderItem {
  @Prop({ required: true })
  productId: string;

  @Prop({ required: true })
  title: string;

  @Prop({ required: true })
  image: string;

  @Prop({ required: true })
  unit: string;

  @Prop({ required: true })
  quantity: number;

  @Prop({ required: true })
  unitPriceKes: number;

  @Prop({ required: true })
  lineTotalKes: number;
}

const OrderItemSubdocSchema = SchemaFactory.createForClass(OrderItemSubdoc);

@Schema({ _id: false })
export class OrderTimelineSubdoc implements OrderTimelineEntry {
  @Prop({ type: String, required: true })
  status: OrderStatus;

  @Prop({ required: true })
  timestamp: string;

  @Prop({ required: true })
  note: string;
}

const OrderTimelineSubdocSchema = SchemaFactory.createForClass(OrderTimelineSubdoc);

@Schema({
  collection: 'orders',
  versionKey: false,
  toJSON: {
    virtuals: false,
    transform: (_doc, ret: Record<string, unknown>) => {
      delete ret._id;
      return ret;
    },
  },
})
export class OrderEntity {
  @Prop({ required: true, unique: true, index: true })
  id: string;

  @Prop({ required: true, unique: true })
  orderNumber: string;

  @Prop({ required: true, index: true })
  checkoutGroupId: string;

  @Prop({ required: true, index: true })
  buyerId: string;

  @Prop({ required: true })
  buyerName: string;

  @Prop({ required: true })
  buyerPhone: string;

  @Prop({ required: true, index: true })
  supplierId: string;

  @Prop({ required: true })
  supplierName: string;

  @Prop({ type: [OrderItemSubdocSchema], default: [] })
  items: OrderItem[];

  @Prop({ required: true })
  subtotalKes: number;

  @Prop({ required: true })
  deliveryFeeKes: number;

  @Prop({ required: true })
  totalKes: number;

  @Prop({ type: String, required: true })
  deliveryZone: GarissaZone;

  @Prop({ required: true })
  deliveryAddress: string;

  @Prop({ type: String, required: true, enum: ['mpesa', 'cod'], default: 'mpesa' })
  paymentMethod: PaymentMethod;

  @Prop({ type: String, required: true, enum: ['pending', 'paid', 'failed'], default: 'pending' })
  paymentStatus: PaymentStatus;

  @Prop({ required: false })
  mpesaReceipt?: string;

  @Prop({ required: false })
  mpesaCheckoutRequestId?: string;

  @Prop({
    type: String,
    required: true,
    enum: ['Pending', 'Confirmed', 'Dispatched', 'Delivered', 'Cancelled'],
    default: 'Pending',
  })
  status: OrderStatus;

  @Prop({ type: [OrderTimelineSubdocSchema], default: [] })
  timeline: OrderTimelineEntry[];

  @Prop({ required: true })
  createdAt: string;
}

export const OrderSchema = SchemaFactory.createForClass(OrderEntity);
