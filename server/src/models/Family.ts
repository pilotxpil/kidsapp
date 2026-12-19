import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IFamily extends Document {
  name: string;
  /** @deprecated use parentIds */
  parentId?: Types.ObjectId;
  parentIds: Types.ObjectId[];
  inviteCode: string;
  settings: {
    language: string;
    theme: string;
  };
  /** free | premium | founder. Legacy docs without it are migrated at boot (see migratePlans). */
  plan?: 'free' | 'premium' | 'founder';
  /** Paid premium end (subscription expiry). Unset = no expiry (founder / lifetime). */
  premiumUntil?: Date;
  premiumWillRenew?: boolean;
  billingSource?: 'revenuecat' | 'play' | 'manual' | 'founder';
  /** Latest Google Play subscription purchase token (verified server-side). */
  playPurchaseToken?: string;
  billingProductId?: string;
  billingUpdatedAt?: Date;
  createdAt: Date;
  /** When the one-time "add your first kid" reminder was sent. */
  kidReminderAt?: Date;
  /** Where the family came from (set once, at signup; see utils/attribution.ts). */
  signup?: {
    heardFrom?: string;
    source?: string;
    medium?: string;
    campaign?: string;
    /** android | ios | web, from the X-Platform header. */
    platform?: string;
  };
  /** This family's code for share links (`?ref=`). Created on first GET /family/referral. */
  referralCode?: string;
  /** Set at signup when the family came through another family's share link. */
  referral?: {
    byFamilyId: Types.ObjectId;
    code: string;
    /** pending until a kid earns points for the first time, then rewarded (see services/referrals.ts). */
    status: 'pending' | 'rewarded';
    rewardedAt?: Date;
  };
  /** Families this one brought that were rewarded (capped by REFERRAL_MAX_REWARDS). */
  referralRewards?: number;
  /** Premium earned through referrals, on top of whatever plan the family has. */
  bonusPremiumUntil?: Date;
}

const familySchema = new Schema<IFamily>(
  {
    name: { type: String, required: true },
    parentId: { type: Schema.Types.ObjectId, ref: 'User' },
    parentIds: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },
    inviteCode: { type: String, unique: true, sparse: true },
    settings: {
      language: { type: String, default: 'he' },
      theme: { type: String, default: 'gaming' },
    },
    // No schema default on purpose: a missing value marks a pre-launch family for migratePlans.
    plan: { type: String, enum: ['free', 'premium', 'founder'] },
    kidReminderAt: { type: Date },
    premiumUntil: { type: Date },
    premiumWillRenew: { type: Boolean },
    billingSource: { type: String, enum: ['revenuecat', 'play', 'manual', 'founder'] },
    playPurchaseToken: { type: String, select: false, index: { sparse: true } },
    billingProductId: { type: String },
    billingUpdatedAt: { type: Date },
    signup: {
      type: new Schema(
        {
          heardFrom: String,
          source: String,
          medium: String,
          campaign: String,
          platform: String,
        },
        { _id: false }
      ),
      default: undefined,
    },
    referralCode: { type: String, unique: true, sparse: true },
    referral: {
      type: new Schema(
        {
          byFamilyId: { type: Schema.Types.ObjectId, ref: 'Family', required: true },
          code: { type: String, required: true },
          status: { type: String, enum: ['pending', 'rewarded'], required: true },
          rewardedAt: Date,
        },
        { _id: false }
      ),
      default: undefined,
    },
    referralRewards: { type: Number },
    bonusPremiumUntil: { type: Date },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

familySchema.index({ 'referral.byFamilyId': 1 }, { sparse: true });

export const Family = mongoose.model<IFamily>('Family', familySchema);
