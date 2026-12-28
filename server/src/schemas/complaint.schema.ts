import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type ComplaintDocument = HydratedDocument<ComplaintEntity>;

@Schema({
  collection: 'complaints',
  versionKey: false,
  toJSON: {
    virtuals: false,
    transform: (_doc, ret: Record<string, unknown>) => {
      delete ret._id;
      return ret;
    },
  },
})
export class ComplaintEntity {
  @Prop({ required: true, unique: true, index: true })
  id: string;

  @Prop({ required: true, index: true })
  userId: string;

  @Prop({ required: true })
  userName: string;

  @Prop({ required: false })
  orderId?: string;

  @Prop({ required: false })
  supplierId?: string;

  @Prop({ required: true })
  subject: string;

  @Prop({ required: true })
  description: string;

  @Prop({ type: String, required: true, enum: ['open', 'investigating', 'resolved'], default: 'open' })
  status: 'open' | 'investigating' | 'resolved';

  @Prop({ required: false })
  resolutionNote?: string;

  @Prop({ required: true })
  createdAt: string;

  @Prop({ required: false })
  resolvedAt?: string;
}

export const ComplaintSchema = SchemaFactory.createForClass(ComplaintEntity);
