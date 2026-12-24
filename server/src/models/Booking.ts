import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type BookingStatus =
  | 'CONFIRMED'
  | 'PARTIALLY_REFUNDED'
  | 'REFUNDED'
  | 'REFUNDED_HOLD_EXPIRED';

export interface IBooking extends Document {
  _id: Types.ObjectId;
  bookingCode: string;
  userId: Types.ObjectId;
  eventId: Types.ObjectId;
  holdId: Types.ObjectId;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  subtotalPaise: number;
  discountPaise: number;
  totalPaise: number;
  status: BookingStatus;
  createdAt: Date;
  updatedAt: Date;
}

const bookingSchema = new Schema<IBooking>(
  {
    bookingCode: { type: String, required: true, unique: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    eventId: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    holdId: { type: Schema.Types.ObjectId, ref: 'Hold', required: true, unique: true },
    razorpayOrderId: { type: String, required: true },
    razorpayPaymentId: { type: String, required: true, unique: true },
    subtotalPaise: { type: Number, required: true, min: 0 },
    discountPaise: { type: Number, required: true, min: 0, default: 0 },
    totalPaise: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ['CONFIRMED', 'PARTIALLY_REFUNDED', 'REFUNDED', 'REFUNDED_HOLD_EXPIRED'],
      default: 'CONFIRMED',
    },
  },
  { timestamps: true },
);

bookingSchema.index({ userId: 1, createdAt: -1 });
bookingSchema.index({ eventId: 1, createdAt: -1 });

export const Booking = mongoose.model<IBooking>('Booking', bookingSchema);
