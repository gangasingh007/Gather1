import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type InventoryMode = 'SEATED' | 'GA';
export type EventStatus = 'DRAFT' | 'PUBLISHED' | 'CANCELLED' | 'SUSPENDED';

export interface IEvent extends Document {
  _id: Types.ObjectId;
  organizerId: Types.ObjectId;
  title: string;
  slug: string;
  description: string;
  category: string;
  city: string;
  venue: string;
  coverImage: {
    url: string;
    publicId?: string;
  };
  inventoryMode: InventoryMode;
  status: EventStatus;
  startTime: Date;
  endTime: Date;
  cancellationCutoffHours: number;
  isFeatured: boolean;
  totalCapacity: number;
  minPricePaise: number;
  createdAt: Date;
  updatedAt: Date;
}

const eventSchema = new Schema<IEvent>(
  {
    organizerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    description: { type: String, required: true, maxlength: 5000 },
    category: { type: String, required: true, trim: true, index: true },
    city: { type: String, required: true, trim: true, index: true },
    venue: { type: String, required: true, trim: true },
    coverImage: {
      url: { type: String, required: true },
      publicId: { type: String },
    },
    inventoryMode: { type: String, enum: ['SEATED', 'GA'], required: true },
    status: {
      type: String,
      enum: ['DRAFT', 'PUBLISHED', 'CANCELLED', 'SUSPENDED'],
      default: 'DRAFT',
      index: true,
    },
    startTime: { type: Date, required: true, index: true },
    endTime: { type: Date, required: true },
    cancellationCutoffHours: { type: Number, default: 24, min: 0 },
    isFeatured: { type: Boolean, default: false },
    totalCapacity: { type: Number, default: 0, min: 0 },
    minPricePaise: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

eventSchema.index({ status: 1, startTime: 1, category: 1 });
eventSchema.index({ title: 'text', description: 'text', city: 'text', venue: 'text' });

export const Event = mongoose.model<IEvent>('Event', eventSchema);
