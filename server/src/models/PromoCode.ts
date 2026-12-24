import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type DiscountType = 'PERCENT' | 'FLAT_PAISE';

export interface IPromoCode extends Document {
  _id: Types.ObjectId;
  eventId: Types.ObjectId;
  code: string;
  discountType: DiscountType;
  value: number;
  maxUses: number;
  usedCount: number;
  expiresAt?: Date;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const promoCodeSchema = new Schema<IPromoCode>(
  {
    eventId: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    discountType: { type: String, enum: ['PERCENT', 'FLAT_PAISE'], required: true },
    value: { type: Number, required: true, min: 1 },
    maxUses: { type: Number, required: true, min: 1 },
    usedCount: { type: Number, default: 0, min: 0 },
    expiresAt: { type: Date },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

promoCodeSchema.index({ eventId: 1, code: 1 }, { unique: true });

export const PromoCode = mongoose.model<IPromoCode>('PromoCode', promoCodeSchema);
