import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IWebhookEvent extends Document {
  _id: Types.ObjectId;
  eventId: string;
  eventType: string;
  payloadHash: string;
  processedAt: Date;
}

const webhookEventSchema = new Schema<IWebhookEvent>(
  {
    eventId: { type: String, required: true, unique: true },
    eventType: { type: String, required: true },
    payloadHash: { type: String, required: true },
    processedAt: { type: Date, default: Date.now },
  },
  { timestamps: false },
);

export const WebhookEvent = mongoose.model<IWebhookEvent>('WebhookEvent', webhookEventSchema);
