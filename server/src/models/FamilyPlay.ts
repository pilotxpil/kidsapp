/** State for what kids of one family do together (2.9): races, sticker swaps, the weekly boss, parents' riddles. */
import mongoose, { Schema, Document, Types } from 'mongoose';
import type { BossId, FamilyRiddleStatus } from '@kidsapp/shared';

const DAY_SECONDS = 24 * 3600;

export interface IDuel extends Document {
  familyId: Types.ObjectId;
  fromId: Types.ObjectId;
  toId: Types.ObjectId;
  seed: number;
  fromScore: number;
  /** The first kid's ghost: GHOST_STEP samples of three integers. */
  trace: number[];
  toScore?: number;
  status: 'waiting' | 'done';
  winnerId?: Types.ObjectId;
  /** The first kid saw the result. */
  seen: boolean;
  /** Who was paid for this race, and on which UTC date. */
  paid: Array<{ kidId: Types.ObjectId; date: string }>;
  createdAt: Date;
}

const duelSchema = new Schema<IDuel>(
  {
    familyId: { type: Schema.Types.ObjectId, ref: 'Family', required: true },
    fromId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    toId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    seed: { type: Number, required: true },
    fromScore: { type: Number, required: true },
    trace: { type: [Number], default: [] },
    toScore: { type: Number },
    status: { type: String, enum: ['waiting', 'done'], default: 'waiting' },
    winnerId: { type: Schema.Types.ObjectId, ref: 'User' },
    seen: { type: Boolean, default: false },
    paid: { type: [{ kidId: Schema.Types.ObjectId, date: String, _id: false }], default: [] },
  },
  { timestamps: true }
);
duelSchema.index({ familyId: 1, createdAt: -1 });
duelSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * DAY_SECONDS });
export const Duel = mongoose.model<IDuel>('Duel', duelSchema);

export interface IStickerTrade extends Document {
  familyId: Types.ObjectId;
  fromId: Types.ObjectId;
  toId: Types.ObjectId;
  give: string;
  want: string;
  status: 'pending' | 'done' | 'declined' | 'cancelled';
  createdAt: Date;
}

const tradeSchema = new Schema<IStickerTrade>(
  {
    familyId: { type: Schema.Types.ObjectId, ref: 'Family', required: true },
    fromId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    toId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    give: { type: String, required: true },
    want: { type: String, required: true },
    status: { type: String, enum: ['pending', 'done', 'declined', 'cancelled'], default: 'pending' },
  },
  { timestamps: true }
);
tradeSchema.index({ familyId: 1, createdAt: -1 });
tradeSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * DAY_SECONDS });
export const StickerTrade = mongoose.model<IStickerTrade>('StickerTrade', tradeSchema);

/** One boss per family and week. The damage is counted from the kids' real deeds, never stored. */
export interface IBossWeek extends Document {
  familyId: Types.ObjectId;
  /** Its Sunday (UTC date). */
  week: string;
  boss: BossId;
  hp: number;
  streak: number;
  beatenAt?: Date;
  claimed: Types.ObjectId[];
}

const bossSchema = new Schema<IBossWeek>(
  {
    familyId: { type: Schema.Types.ObjectId, ref: 'Family', required: true },
    week: { type: String, required: true },
    boss: { type: String, required: true },
    hp: { type: Number, required: true },
    streak: { type: Number, default: 0 },
    beatenAt: { type: Date },
    claimed: { type: [Schema.Types.ObjectId], default: [] },
  },
  { timestamps: true }
);
bossSchema.index({ familyId: 1, week: 1 }, { unique: true });
export const BossWeek = mongoose.model<IBossWeek>('BossWeek', bossSchema);

export interface IFamilyRiddle extends Document {
  familyId: Types.ObjectId;
  kidId: Types.ObjectId;
  parentId: Types.ObjectId;
  from: string;
  prompt: string;
  answer: string;
  /** Shuffled, with the answer among them; empty when the kid types. */
  choices: string[];
  points: number;
  status: FamilyRiddleStatus;
  guesses: string[];
  /** UTC date it was solved or missed. */
  doneDate?: string;
  createdAt: Date;
}

const familyRiddleSchema = new Schema<IFamilyRiddle>(
  {
    familyId: { type: Schema.Types.ObjectId, ref: 'Family', required: true },
    kidId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    parentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    from: { type: String, required: true },
    prompt: { type: String, required: true },
    answer: { type: String, required: true },
    choices: { type: [String], default: [] },
    points: { type: Number, default: 0 },
    status: { type: String, enum: ['open', 'won', 'missed'], default: 'open' },
    guesses: { type: [String], default: [] },
    doneDate: { type: String },
  },
  { timestamps: true }
);
familyRiddleSchema.index({ familyId: 1, createdAt: -1 });
familyRiddleSchema.index({ kidId: 1, status: 1 });
export const FamilyRiddle = mongoose.model<IFamilyRiddle>('FamilyRiddle', familyRiddleSchema);
