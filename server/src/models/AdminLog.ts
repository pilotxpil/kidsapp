import mongoose, { Schema, Document, Types } from 'mongoose';

/** One row per change made from the admin console (who did what to which family), kept for a year. */
export interface IAdminLog extends Document {
  action: string;
  summary: string;
  familyId?: Types.ObjectId;
  userId?: Types.ObjectId;
  ip?: string;
  createdAt: Date;
}

const adminLogSchema = new Schema<IAdminLog>(
  {
    action: { type: String, required: true },
    summary: { type: String, required: true },
    familyId: { type: Schema.Types.ObjectId, ref: 'Family', index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User' },
    ip: { type: String },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

adminLogSchema.index({ createdAt: -1 });
adminLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 365 * 24 * 60 * 60, name: 'ttl_1y' });

export const AdminLog = mongoose.model<IAdminLog>('AdminLog', adminLogSchema);
