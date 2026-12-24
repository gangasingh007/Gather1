import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type TicketStatus = 'VALID' | 'CHECKED_IN' | 'CANCELLED';

export interface ITicket extends Document {
  _id: Types.ObjectId;
  bookingId: Types.ObjectId;
  eventId: Types.ObjectId;
  userId: Types.ObjectId;
  tierId: Types.ObjectId;
  seatId?: Types.ObjectId;
  seatLabel?: string;
  ticketCode: string;
  qrNonce: string;
  pricePaise: number;
  status: TicketStatus;
  checkedInAt?: Date;
  checkedInBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ticketSchema = new Schema<ITicket>(
  {
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', required: true, index: true },
    eventId: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tierId: { type: Schema.Types.ObjectId, ref: 'TicketTier', required: true },
    seatId: { type: Schema.Types.ObjectId, ref: 'Seat' },
    seatLabel: { type: String },
    ticketCode: { type: String, required: true, unique: true },
    qrNonce: { type: String, required: true },
    pricePaise: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ['VALID', 'CHECKED_IN', 'CANCELLED'],
      default: 'VALID',
    },
    checkedInAt: { type: Date },
    checkedInBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

// Guarantees at the database layer that a physical seat can NEVER have two active tickets.
ticketSchema.index(
  { eventId: 1, seatId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ['VALID', 'CHECKED_IN'] },
      seatId: { $type: 'objectId' },
    },
  },
);
ticketSchema.index({ eventId: 1, status: 1 });

export const Ticket = mongoose.model<ITicket>('Ticket', ticketSchema);
