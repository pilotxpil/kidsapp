/**
 * What kids of one family do together (2.9): races against a sibling's ghost, sticker swaps, the
 * weekly boss, and riddles written by the parents. Server and app share these rules.
 */
import type { PetEquipped, StickerRarity } from './play';
import type { PetCharId } from './petWorld';
import { normalizeRiddleGuess } from './dailyRiddles';

export interface FamilyKid {
  kidId: string;
  name: string;
  char: PetCharId;
  stage: number;
  equipped: PetEquipped;
}

// ---------------------------------------------------------------- races

/** Race pay, in sparkles. Only this many races a day pay; more are for fun. */
export const DUEL_WIN_SPARKLES = 25;
export const DUEL_LOSE_SPARKLES = 10;
export const DUEL_PAID_PER_DAY = 3;
/** New races one kid can open per day, and how long a race waits for an answer. */
export const DUEL_NEW_PER_DAY = 6;
export const DUEL_DAYS = 3;
/** The ghost: one sample every GHOST_STEP seconds, three integers each (distance ×10, x ×100, y ×100). */
export const GHOST_STEP = 0.25;
export const GHOST_MAX_SAMPLES = 1600;

export type DuelStatus = 'waiting' | 'done' | 'expired';

export interface KidDuel {
  id: string;
  from: FamilyKid;
  to: FamilyKid;
  seed: number;
  status: DuelStatus;
  fromScore: number;
  toScore?: number;
  /** Kid id of the winner; absent on a draw or while waiting. */
  winnerId?: string;
  /** The kid asking opened this race and hasn't seen its result yet. */
  unseen?: boolean;
  createdAt: string;
}

export interface DuelResult {
  duel: KidDuel;
  outcome: 'sent' | 'win' | 'lose' | 'draw';
  sparkles: number;
}

/** Small seeded generator, so both kids get the same course. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- sticker swaps

export const TRADE_DAYS = 3;
export const TRADE_MAX_OPEN = 3;

export interface TradeSticker {
  id: string;
  emoji: string;
  name: string;
  rarity: StickerRarity;
  /** How many its owner has. */
  count: number;
  /** The other kid doesn't have it yet. */
  isNew: boolean;
}

/**
 * Only spare copies move, so nobody loses a sticker. A gold one (5 copies) never drops back
 * below gold, which also means its sparkles can't be earned twice.
 */
export function isSpareSticker(count: number, goldCount: number): boolean {
  return count >= 2 && count !== goldCount;
}

export interface TradeOptions {
  kid: FamilyKid;
  /** Spares of the asking kid, and of the other one. */
  mine: TradeSticker[];
  theirs: TradeSticker[];
}

export type TradeStatus = 'pending' | 'done' | 'declined' | 'cancelled' | 'expired';

export interface StickerTrade {
  id: string;
  from: FamilyKid;
  to: FamilyKid;
  /** What `from` gives and what they want back. */
  give: TradeSticker;
  want: TradeSticker;
  status: TradeStatus;
  createdAt: string;
}

export interface KidSocial {
  siblings: FamilyKid[];
  duels: KidDuel[];
  trades: StickerTrade[];
  /** Races that still pay today. */
  paidDuelsLeft: number;
  gamesEnabled: boolean;
}

// ---------------------------------------------------------------- the weekly boss

export type BossId = 'slime' | 'cyclops' | 'yeti' | 'octo' | 'volcano' | 'shadow';

export interface BossDef {
  id: BossId;
  name: string;
  tagline: string;
  color: string;
}

export const BOSSES: BossDef[] = [
  { id: 'slime', name: 'ריריק', tagline: 'דביק, ירוק ומאוד רעב', color: '#6FD84E' },
  { id: 'cyclops', name: 'עינגוף', tagline: 'עין אחת שרואה הכול', color: '#7B61FF' },
  { id: 'yeti', name: 'יטי הקפוא', tagline: 'שונא שמפריעים לו לישון', color: '#8FD6FF' },
  { id: 'octo', name: 'שמונזרוע', tagline: 'שמונה זרועות, אפס סבלנות', color: '#FF6FB5' },
  { id: 'volcano', name: 'געשון', tagline: 'חם עליו כל השנה', color: '#FF7A3D' },
  { id: 'shadow', name: 'צללון', tagline: 'מפחד רק ממי שלומד', color: '#5A4A9C' },
];
export const BOSS_BY_ID = Object.fromEntries(BOSSES.map((b) => [b.id, b])) as Record<BossId, BossDef>;

/** Damage of each good deed. Everything is counted from what the family really did this week. */
export const BOSS_DAMAGE = { riddle: 10, champion: 20, word: 10, lesson: 10, task: 12 } as const;
export type BossDeed = keyof typeof BOSS_DAMAGE;
/** Tasks that count per kid per day, so many tiny tasks don't finish the boss in one go. */
export const BOSS_TASKS_PER_DAY = 5;
export const BOSS_HP_PER_KID = 200;
/** Every win in a row makes the next boss this much stronger, up to the max. */
export const BOSS_STREAK_BONUS = 0.1;
export const BOSS_STREAK_MAX = 5;
export const BOSS_SPARKLES = 60;

export interface FamilyBoss {
  week: string;
  boss: BossId;
  hp: number;
  /** Damage so far, at most `hp`. */
  damage: number;
  beaten: boolean;
  /** Bosses beaten in a row before this one. */
  streak: number;
  /** Days left in the week, today included. */
  daysLeft: number;
  kids: Array<FamilyKid & { damage: number; deeds: Partial<Record<BossDeed, number>> }>;
  /** A treasure this kid can open now: this week's, or last week's if it was left closed. */
  treasure: { week: string; boss: BossId } | null;
  /** This week's treasure was already opened. */
  claimed: boolean;
}

// ---------------------------------------------------------------- riddles from the parents

export const FAMILY_RIDDLE_POINTS = [0, 5, 10, 20, 30] as const;
export const FAMILY_RIDDLE_MAX_OPEN = 5;
export const FAMILY_RIDDLE_ATTEMPTS = 3;
export const FAMILY_RIDDLE_MAX_PROMPT = 240;
export const FAMILY_RIDDLE_MAX_ANSWER = 60;

/** Kids type "הכלב!" where the parent wrote "כלב": punctuation, vowel marks and a leading ה don't count. */
export function familyAnswerMatches(answer: string, guess: string): boolean {
  const clean = (v: string) => {
    const n = normalizeRiddleGuess(v.replace(/[\u0591-\u05c7]/g, '').replace(/[.,!?;:]+/g, ' '));
    return n.length > 3 && n.startsWith('ה') ? n.slice(1) : n;
  };
  return clean(guess) !== '' && clean(guess) === clean(answer);
}

export type FamilyRiddleStatus = 'open' | 'won' | 'missed';

/** As the kid sees it: the answer only once it is over. */
export interface KidFamilyRiddle {
  id: string;
  /** Name of the parent who wrote it. */
  from: string;
  prompt: string;
  /** Empty: the kid types the answer. */
  choices: string[];
  points: number;
  status: FamilyRiddleStatus;
  attempts: number;
  maxAttempts: number;
  answer?: string;
}

export interface ParentFamilyRiddle extends KidFamilyRiddle {
  kidId: string;
  answer: string;
  guesses: string[];
  createdAt: string;
}

export interface CreateFamilyRiddle {
  kidIds: string[];
  prompt: string;
  answer: string;
  /** Wrong answers to choose from; none = the kid types. */
  wrong?: string[];
  points: number;
}

/** What the kid home shows of all this. */
export interface PlayHubFamily {
  siblings: number;
  boss: FamilyBoss | null;
  /** Races and swaps waiting for this kid, and race results not seen yet. */
  duelsWaiting: number;
  duelFrom?: string;
  duelResults: number;
  tradesWaiting: number;
  riddles: KidFamilyRiddle[];
}
