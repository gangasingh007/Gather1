import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type RefundReason = 'HOLD_EXPIRED_CONFLICT' | 'ATTENDEE_CANCEL' | 'EVENT_CANCELLED';
export type RefundStatus = 'PENDING' | 'PROCESSED' | 'FAILED';

export interface IRefund extends Document {
  _id: Types.ObjectId;
  bookingId?: Types.ObjectId;
  holdId?: Types.ObjectId;
  userId: Types.ObjectId;
  eventId: Types.ObjectId;
  razorpayPaymentId: string;
  razorpayRefundId?: string;
  amountPaise: number;
  reason: RefundReason;
  status: RefundStatus;
  errorMessage?: string;
  createdAt: Date;
  updatedAt: Date;
}

const refundSchema = new Schema<IRefund>(
  {
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', index: true },
    holdId: { type: Schema.Types.ObjectId, ref: 'Hold', index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    eventId: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    razorpayPaymentId: { type: String, required: true, index: true },
    razorpayRefundId: { type: String },
    amountPaise: { type: Number, required: true, min: 0 },
    reason: {
      type: String,
      enum: ['HOLD_EXPIRED_CONFLICT', 'ATTENDEE_CANCEL', 'EVENT_CANCELLED'],
      required: true,
    },
    status: {
      type: String,
      enum: ['PENDING', 'PROCESSED', 'FAILED'],
      default: 'PENDING',
    },
    errorMessage: { type: String },
  },
  { timestamps: true },
);

refundSchema.index({ razorpayRefundId: 1 }, { unique: true, sparse: true });

export const Refund = mongoose.model<IRefund>('Refund', refundSchema);
