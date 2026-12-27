/**
 * State for the 2.5 kid play layer: sticker album, Piko the pet, the secret-word game, the daily
 * mini lesson and the first-week quest. One small collection per feature, keyed by kid (and date
 * where it is a daily game).
 */
import mongoose, { Schema, Document, Types } from 'mongoose';
import type { PetCharId, PetGameId, PetMissionKind, PetPlaceId, PetRoom } from '@kidsapp/shared';

export interface IKidAlbum extends Document {
  kidId: Types.ObjectId;
  familyId: Types.ObjectId;
  /** stickerId -> how many the kid has. */
  stickers: Map<string, number>;
  /** Sets whose completion bonus was paid. */
  completedSets: string[];
}

const albumSchema = new Schema<IKidAlbum>(
  {
    kidId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    familyId: { type: Schema.Types.ObjectId, ref: 'Family', required: true },
    stickers: { type: Map, of: Number, default: {} },
    completedSets: { type: [String], default: [] },
  },
  { timestamps: true }
);
export const KidAlbum = mongoose.model<IKidAlbum>('KidAlbum', albumSchema);

/** One UTC day of Piko's games and missions; replaced when the date changes. */
export interface PetDay {
  date: string;
  /** Sparkles and pet XP the games paid today (both capped). */
  sparkles: number;
  xp: number;
  missions: Array<{ id: PetMissionKind; target: number; progress: number }>;
  /** Which games were played today (for the all_games mission). */
  played: PetGameId[];
  bonusPaid: boolean;
}

export interface IKidPet extends Document {
  kidId: Types.ObjectId;
  familyId: Types.ObjectId;
  name: string;
  xp: number;
  /** 0–100, as of `decayAt` (both drop slowly over time). */
  fullness: number;
  joy: number;
  decayAt: Date;
  /** UTC date of the last play, and of the feeds counted in `feedsToday`. */
  playDate?: string;
  feedDate?: string;
  feedsToday: number;
  fedEver: boolean;
  /** Shop items the kid bought, and what Piko wears (slot -> item id). */
  ownedItems: string[];
  equipped: { hat?: string; color?: string; acc?: string };
  // ---- 2.8 Piko's world
  sparkles: number;
  char: PetCharId;
  chars: PetCharId[];
  /** Name per character; `name` is always the current one's. */
  charNames: Partial<Record<PetCharId, string>>;
  place: PetPlaceId;
  places: PetPlaceId[];
  /** Highest level whose gift was opened. */
  claimedLevel: number;
  best: Partial<Record<PetGameId, number>>;
  /** Best scores of one week (key = its Sunday, UTC date). */
  weekBest: { week?: string } & Partial<Record<PetGameId, number>>;
  day?: PetDay;
  // ---- 2.9 the pet's room
  room?: PetRoom;
  /** Furniture bought (free pieces are not listed). */
  furniture: string[];
}

const petSchema = new Schema<IKidPet>(
  {
    kidId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    familyId: { type: Schema.Types.ObjectId, ref: 'Family', required: true },
    name: { type: String, required: true },
    xp: { type: Number, default: 0 },
    fullness: { type: Number, default: 70 },
    joy: { type: Number, default: 70 },
    decayAt: { type: Date, default: () => new Date() },
    playDate: { type: String },
    feedDate: { type: String },
    feedsToday: { type: Number, default: 0 },
    fedEver: { type: Boolean, default: false },
    ownedItems: { type: [String], default: [] },
    equipped: { type: Schema.Types.Mixed, default: {} },
    sparkles: { type: Number, default: 0 },
    char: { type: String, default: 'star' },
    chars: { type: [String], default: ['star'] },
    charNames: { type: Schema.Types.Mixed, default: {} },
    place: { type: String, default: 'home' },
    places: { type: [String], default: ['home'] },
    claimedLevel: { type: Number, default: 1 },
    best: { type: Schema.Types.Mixed, default: {} },
    weekBest: { type: Schema.Types.Mixed, default: {} },
    day: { type: Schema.Types.Mixed },
    room: { type: Schema.Types.Mixed },
    furniture: { type: [String], default: [] },
  },
  { timestamps: true }
);
petSchema.index({ familyId: 1 });
export const KidPet = mongoose.model<IKidPet>('KidPet', petSchema);

export interface IWordGame extends Document {
  kidId: Types.ObjectId;
  familyId: Types.ObjectId;
  date: string;
  wordId: string;
  /** Each guess as folded letters joined (see wordLetters). */
  guesses: string[];
  status: 'open' | 'won' | 'lost';
}

const wordGameSchema = new Schema<IWordGame>(
  {
    kidId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    familyId: { type: Schema.Types.ObjectId, ref: 'Family', required: true },
    date: { type: String, required: true },
    wordId: { type: String, required: true },
    guesses: { type: [String], default: [] },
    status: { type: String, enum: ['open', 'won', 'lost'], default: 'open' },
  },
  { timestamps: true }
);
wordGameSchema.index({ kidId: 1, date: 1 }, { unique: true });
export const WordGame = mongoose.model<IWordGame>('WordGame', wordGameSchema);

export interface IDailyLesson extends Document {
  kidId: Types.ObjectId;
  familyId: Types.ObjectId;
  date: string;
  packId: string;
  activityIds: string[];
  answers: Array<{ activityId: string; correct: boolean }>;
  status: 'open' | 'done';
}

const dailyLessonSchema = new Schema<IDailyLesson>(
  {
    kidId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    familyId: { type: Schema.Types.ObjectId, ref: 'Family', required: true },
    date: { type: String, required: true },
    packId: { type: String, required: true },
    activityIds: { type: [String], required: true },
    answers: { type: [{ activityId: String, correct: Boolean, _id: false }], default: [] },
    status: { type: String, enum: ['open', 'done'], default: 'open' },
  },
  { timestamps: true }
);
dailyLessonSchema.index({ kidId: 1, date: 1 }, { unique: true });
export const DailyLesson = mongoose.model<IDailyLesson>('DailyLesson', dailyLessonSchema);

export interface IWelcomeQuest extends Document {
  kidId: Types.ObjectId;
  familyId: Types.ObjectId;
  /** UTC date of day 1. */
  startDate: string;
  claimed: string[];
  chestClaimed: boolean;
}

const welcomeQuestSchema = new Schema<IWelcomeQuest>(
  {
    kidId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    familyId: { type: Schema.Types.ObjectId, ref: 'Family', required: true },
    startDate: { type: String, required: true },
    claimed: { type: [String], default: [] },
    chestClaimed: { type: Boolean, default: false },
  },
  { timestamps: true }
);
export const WelcomeQuest = mongoose.model<IWelcomeQuest>('WelcomeQuest', welcomeQuestSchema);
