import mongoose, { Schema, Document, Types } from 'mongoose';

export type DailyRiddleClaimStatus = 'open' | 'won' | 'missed';

export interface IDailyRiddleClaim extends Document {
  kidId: Types.ObjectId;
  familyId: Types.ObjectId;
  date: string;
  /** math | language | champion (the bonus riddle) — one claim per kid per day per slot. */
  slot: 'math' | 'language' | 'champion';
  riddleId: string;
  status: DailyRiddleClaimStatus;
  attempts: number;
  /** The choice or wording the kid submitted. */
  guess?: string;
  /** Champion riddle: every typed try, in order. */
  guesses?: string[];
  appeal?: 'pending' | 'rejected' | 'approved';
  createdAt: Date;
}

const dailyRiddleClaimSchema = new Schema<IDailyRiddleClaim>(
  {
    kidId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    familyId: { type: Schema.Types.ObjectId, ref: 'Family', required: true },
    date: { type: String, required: true },
    slot: { type: String, enum: ['math', 'language', 'champion'], default: 'math' },
    riddleId: { type: String, required: true },
    status: { type: String, enum: ['open', 'won', 'missed'], required: true },
    attempts: { type: Number, default: 0 },
    guess: { type: String },
    guesses: { type: [String], default: undefined },
    appeal: { type: String, enum: ['pending', 'rejected', 'approved'] },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

dailyRiddleClaimSchema.index({ kidId: 1, date: 1, slot: 1 }, { unique: true });
dailyRiddleClaimSchema.index({ kidId: 1, status: 1, riddleId: 1 });
dailyRiddleClaimSchema.index({ familyId: 1, date: 1 });

export const DailyRiddleClaim = mongoose.model<IDailyRiddleClaim>(
  'DailyRiddleClaim',
  dailyRiddleClaimSchema
);
