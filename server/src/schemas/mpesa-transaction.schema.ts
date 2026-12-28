import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type MpesaTransactionDocument = HydratedDocument<MpesaTransactionEntity>;

@Schema({
  collection: 'mpesa_transactions',
  versionKey: false,
  toJSON: {
    virtuals: false,
    transform: (_doc, ret: Record<string, unknown>) => {
      delete ret._id;
      return ret;
    },
  },
})
export class MpesaTransactionEntity {
  @Prop({ required: true, unique: true, index: true })
  checkoutRequestId: string;

  @Prop({ required: true })
  merchantRequestId: string;

  @Prop({ type: [String], default: [] })
  orderIds: string[];

  @Prop({ required: true })
  phone: string;

  @Prop({ required: true })
  amountKes: number;

  @Prop({ type: String, required: true, enum: ['pending', 'completed', 'failed'], default: 'pending' })
  status: 'pending' | 'completed' | 'failed';

  @Prop({ required: false })
  mpesaReceiptNumber?: string;

  @Prop({ required: false })
  resultDesc?: string;

  @Prop({ type: String, required: true, enum: ['sandbox-demo', 'daraja-live'], default: 'sandbox-demo' })
  mode: 'sandbox-demo' | 'daraja-live';

  @Prop({ required: true })
  createdAt: string;

  @Prop({ required: true })
  updatedAt: string;
}

export const MpesaTransactionSchema = SchemaFactory.createForClass(MpesaTransactionEntity);
