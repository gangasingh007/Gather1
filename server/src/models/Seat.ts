import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type SeatStatus = 'AVAILABLE' | 'HELD' | 'BOOKED';

export interface ISeat extends Document {
  _id: Types.ObjectId;
  eventId: Types.ObjectId;
  tierId: Types.ObjectId;
  section: string;
  row: string;
  number: number;
  label: string;
  isDisabled: boolean;
  status: SeatStatus;
  currentHoldId?: Types.ObjectId | null;
  holdExpiresAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const seatSchema = new Schema<ISeat>(
  {
    eventId: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    tierId: { type: Schema.Types.ObjectId, ref: 'TicketTier', required: true },
    section: { type: String, required: true, trim: true },
    row: { type: String, required: true, trim: true },
    number: { type: Number, required: true, min: 1 },
    label: { type: String, required: true, trim: true },
    isDisabled: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['AVAILABLE', 'HELD', 'BOOKED'],
      default: 'AVAILABLE',
    },
    currentHoldId: { type: Schema.Types.ObjectId, ref: 'Hold', default: null },
    holdExpiresAt: { type: Date, default: null },
  },
  { timestamps: true },
);

seatSchema.index({ eventId: 1, section: 1, row: 1, number: 1 }, { unique: true });
seatSchema.index({ eventId: 1, status: 1, holdExpiresAt: 1 });
seatSchema.index({ currentHoldId: 1 });

export const Seat = mongoose.model<ISeat>('Seat', seatSchema);
