import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IAnnouncement extends Document {
  _id: Types.ObjectId;
  eventId: Types.ObjectId;
  organizerId: Types.ObjectId;
  message: string;
  createdAt: Date;
}

const announcementSchema = new Schema<IAnnouncement>(
  {
    eventId: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    organizerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    message: { type: String, required: true, trim: true, maxlength: 500 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

announcementSchema.index({ eventId: 1, createdAt: -1 });

export const Announcement = mongoose.model<IAnnouncement>('Announcement', announcementSchema);
