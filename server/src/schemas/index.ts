export * from './user.schema';
export * from './supplier.schema';
export * from './product.schema';
export * from './review.schema';
export * from './rfq.schema';
export * from './order.schema';
export * from './mpesa-transaction.schema';
export * from './complaint.schema';

export function stripMongo<T>(doc: unknown): T {
  if (!doc) return doc as T;
  const obj =
    typeof (doc as { toJSON?: () => unknown }).toJSON === 'function'
      ? (doc as { toJSON: () => Record<string, unknown> }).toJSON()
      : { ...(doc as Record<string, unknown>) };
  delete obj._id;
  delete obj.__v;
  return obj as T;
}
