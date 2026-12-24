import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type WaitlistStatus = 'WAITING' | 'OFFERED' | 'CLAIMED' | 'EXPIRED';

export interface IWaitlistEntry extends Document {
  _id: Types.ObjectId;
  eventId: Types.ObjectId;
  tierId?: Types.ObjectId;
  userId: Types.ObjectId;
  qty: number;
  status: WaitlistStatus;
  offerToken?: string;
  offerExpiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const waitlistEntrySchema = new Schema<IWaitlistEntry>(
  {
    eventId: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    tierId: { type: Schema.Types.ObjectId, ref: 'TicketTier' },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    qty: { type: Number, required: true, min: 1, max: 6, default: 1 },
    status: {
      type: String,
      enum: ['WAITING', 'OFFERED', 'CLAIMED', 'EXPIRED'],
      default: 'WAITING',
    },
    offerToken: { type: String },
    offerExpiresAt: { type: Date },
  },
  { timestamps: true },
);

waitlistEntrySchema.index({ eventId: 1, status: 1, createdAt: 1 });
waitlistEntrySchema.index(
  { eventId: 1, userId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['WAITING', 'OFFERED'] } },
  },
);

export const WaitlistEntry = mongoose.model<IWaitlistEntry>('WaitlistEntry', waitlistEntrySchema);
