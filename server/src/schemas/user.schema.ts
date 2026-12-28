import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { Address, UserRole } from '../types';

export type UserDocument = HydratedDocument<UserEntity>;

@Schema({
  _id: false,
})
export class AddressSubdoc implements Address {
  @Prop({ required: true })
  id: string;

  @Prop({ required: true })
  label: string;

  @Prop({ type: String, required: true })
  zone: Address['zone'];

  @Prop({ required: true })
  streetDetails: string;

  @Prop({ required: true })
  phone: string;

  @Prop({ default: false })
  isDefault: boolean;
}

const AddressSubdocSchema = SchemaFactory.createForClass(AddressSubdoc);

@Schema({
  collection: 'users',
  versionKey: false,
  toJSON: {
    virtuals: false,
    transform: (_doc, ret: Record<string, unknown>) => {
      delete ret._id;
      return ret;
    },
  },
})
export class UserEntity {
  @Prop({ required: true, unique: true, index: true })
  id: string;

  @Prop({ required: true })
  name: string;

  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email: string;

  @Prop({ required: true })
  phone: string;

  @Prop({ required: true })
  passwordHash: string;

  @Prop({ type: String, required: true, enum: ['customer', 'seller', 'admin'], default: 'customer' })
  role: UserRole;

  @Prop({ required: false })
  businessId?: string;

  @Prop({ type: [String], default: [] })
  wishlist: string[];

  @Prop({ type: [AddressSubdocSchema], default: [] })
  addresses: Address[];

  @Prop({ default: true })
  active: boolean;

  @Prop({ required: true })
  createdAt: string;
}

export const UserSchema = SchemaFactory.createForClass(UserEntity);
