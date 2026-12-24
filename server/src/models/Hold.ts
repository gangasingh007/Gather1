import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { InventoryMode } from './Event.js';

export type HoldStatus = 'ACTIVE' | 'CONFIRMED' | 'EXPIRED' | 'RELEASED' | 'SUPERSEDED';

export interface IHoldGaItem {
  tierId: Types.ObjectId;
  qty: number;
  unitPricePaise: number;
}

export interface IHold extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  eventId: Types.ObjectId;
  inventoryMode: InventoryMode;
  seatIds: Types.ObjectId[];
  gaItems: IHoldGaItem[];
  promoCodeId?: Types.ObjectId;
  subtotalPaise: number;
  discountPaise: number;
  totalPaise: number;
  razorpayOrderId?: string;
  status: HoldStatus;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const holdGaItemSchema = new Schema<IHoldGaItem>(
  {
    tierId: { type: Schema.Types.ObjectId, ref: 'TicketTier', required: true },
    qty: { type: Number, required: true, min: 1 },
    unitPricePaise: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const holdSchema = new Schema<IHold>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    eventId: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    inventoryMode: { type: String, enum: ['SEATED', 'GA'], required: true },
    seatIds: { type: [Schema.Types.ObjectId], ref: 'Seat', default: [] },
    gaItems: { type: [holdGaItemSchema], default: [] },
    promoCodeId: { type: Schema.Types.ObjectId, ref: 'PromoCode' },
    subtotalPaise: { type: Number, required: true, min: 0 },
    discountPaise: { type: Number, required: true, min: 0, default: 0 },
    totalPaise: { type: Number, required: true, min: 0 },
    razorpayOrderId: { type: String },
    status: {
      type: String,
      enum: ['ACTIVE', 'CONFIRMED', 'EXPIRED', 'RELEASED', 'SUPERSEDED'],
      default: 'ACTIVE',
    },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

holdSchema.index({ userId: 1, eventId: 1, status: 1 });
holdSchema.index({ status: 1, expiresAt: 1 });
holdSchema.index({ razorpayOrderId: 1 }, { unique: true, sparse: true });

export const Hold = mongoose.model<IHold>('Hold', holdSchema);
