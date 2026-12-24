import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type OrganizerApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface IOrganizerProfile extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  displayName: string;
  bio: string;
  website?: string;
  status: OrganizerApprovalStatus;
  reviewedBy?: Types.ObjectId;
  reviewedAt?: Date;
  rejectionReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const organizerProfileSchema = new Schema<IOrganizerProfile>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    displayName: { type: String, required: true, trim: true, maxlength: 120 },
    bio: { type: String, required: true, trim: true, maxlength: 1000 },
    website: { type: String, trim: true },
    status: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'REJECTED'],
      default: 'PENDING',
      index: true,
    },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    rejectionReason: { type: String, trim: true },
  },
  { timestamps: true },
);

export const OrganizerProfile = mongoose.model<IOrganizerProfile>(
  'OrganizerProfile',
  organizerProfileSchema,
);
