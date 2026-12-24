import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface ITicketTier extends Document {
  _id: Types.ObjectId;
  eventId: Types.ObjectId;
  name: string;
  pricePaise: number;
  perks: string[];
  isFeatured: boolean;
  capacity: number; // Used directly in GA mode; computed from seats in SEATED mode
  soldCount: number;
  heldCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const ticketTierSchema = new Schema<ITicketTier>(
  {
    eventId: { type: Schema.Types.ObjectId, ref: 'Event', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    pricePaise: { type: Number, required: true, min: 0 },
    perks: { type: [String], default: [] },
    isFeatured: { type: Boolean, default: false },
    capacity: { type: Number, required: true, min: 0, default: 0 },
    soldCount: { type: Number, required: true, min: 0, default: 0 },
    heldCount: { type: Number, required: true, min: 0, default: 0 },
  },
  { timestamps: true },
);

ticketTierSchema.index({ eventId: 1, pricePaise: 1 });

export const TicketTier = mongoose.model<ITicketTier>('TicketTier', ticketTierSchema);
