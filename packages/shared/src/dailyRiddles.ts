export const DAILY_RIDDLE_POINTS = 15;

export type DailyRiddlePlayStatus = 'open' | 'won' | 'missed' | 'appealed';

/** Kid asked a parent to accept an answer that was right, but not the exact wording. */
export type DailyRiddleAppeal = 'pending' | 'rejected';

/**
 * A kid appeals a missed riddle on its own day; a parent can accept or reject the appeal that day
 * and for this many days after it.
 */
export const RIDDLE_APPEAL_DAYS = 3;

export type DailyRiddleCat = 'pic' | 'odd' | 'idiom' | 'math' | 'logic' | 'word';

/** Each kid gets one riddle per track per day. */
export type RiddleTrack = 'math' | 'language';
export const RIDDLE_TRACKS: RiddleTrack[] = ['math', 'language'];
export const RIDDLE_TRACK_LABELS: Record<RiddleTrack, string> = { math: 'חידת חשבון', language: 'חידת שפה' };

export type RiddleVisualPart = {
  text: string;
  size?: 's' | 'm' | 'l';
};

export type RiddleVisual =
  | { kind: 'grid3' }
  | { kind: 'triangles' }
  | { kind: 'row'; parts: RiddleVisualPart[] }
  | { kind: 'stack'; parts: RiddleVisualPart[] }
  | { kind: 'bag'; emoji: string }
  | { kind: 'forest'; hidden: string }
  /** An uploaded picture, served at /app/images/:id. `ratio` = width / height. Apps from 2.3.1. */
  | { kind: 'image'; id: string; ratio?: number; alt?: string };

/** First app version that can show `{ kind: 'image' }`; older apps draw unknown kinds as the forest. */
export const RIDDLE_IMAGE_MIN_APP_VERSION = '2.3.1';

export interface DailyRiddleEntry {
  id: string;
  track: RiddleTrack;
  cat: DailyRiddleCat;
  /** Optional grade range (1–6) the riddle suits. */
  minGrade?: number;
  maxGrade?: number;
  prompt: string;
  extra?: string;
  visual?: RiddleVisual;
  hint: string;
  answer: string;
  alts?: string[];
  why: string;
  choices: string[];
  /** Seasonal riddle (an id from RIDDLE_EVENTS): only picked while that event runs. */
  event?: string;
  /** Can be the champion riddle, answered by typing (so `answer`/`alts` must cover what kids type). */
  champion?: boolean;
}

/** A seasonal event: its riddles replace the regular pick on these UTC dates (inclusive). */
export interface RiddleEvent {
  id: string;
  title: string;
  from: string;
  to: string;
}

export const RIDDLE_EVENTS: RiddleEvent[] = [
  { id: 'hanukkah', title: 'חנוכה', from: '2026-12-04', to: '2026-12-12' },
  // The holiday itself: January 23, 2027
  { id: 'tubishvat', title: 'ט״ו בשבט', from: '2027-01-19', to: '2027-01-25' },
  // Purim: March 23, 2027 (Shushan Purim on the 24th)
  { id: 'purim', title: 'פורים', from: '2027-03-17', to: '2027-03-25' },
];

export function activeRiddleEvent(date: string): RiddleEvent | undefined {
  return RIDDLE_EVENTS.find((e) => date >= e.from && date <= e.to);
}

/** 1-based day of the event on `date` (Hanukkah: the night's candle count). */
export function riddleEventDay(event: RiddleEvent, date: string): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${event.from}T00:00:00Z`)) / 86400000) + 1;
}

export interface KidDailyRiddle {
  date: string;
  /** Which of today's riddles this is. Absent from API builds before 2.2 (treat as 'math'). */
  slot?: RiddleTrack;
  id: string;
  cat: DailyRiddleCat;
  prompt: string;
  extra?: string;
  visual?: RiddleVisual;
  choices: string[];
  points: number;
  status: DailyRiddlePlayStatus;
  attempts: number;
  /** The answer the kid submitted, once the riddle is no longer open. */
  guess?: string;
  /** Set when the kid appealed a miss, until a parent accepts it (then status is won). */
  appeal?: DailyRiddleAppeal;
  hint?: string;
  why?: string;
  answer?: string;
  /** Set on seasonal riddles (see RIDDLE_EVENTS). */
  event?: string;
}

/** Bonus riddle that unlocks once both of today's riddles were answered. Typed answer, no choices. */
export const CHAMPION_RIDDLE_POINTS = 30;
export const CHAMPION_MAX_ATTEMPTS = 3;

export type ChampionRiddleStatus = 'locked' | 'open' | 'won' | 'missed';

export interface KidChampionRiddle {
  date: string;
  status: ChampionRiddleStatus;
  points: number;
  maxAttempts: number;
  attempts: number;
  /** Absent while locked. */
  id?: string;
  track?: RiddleTrack;
  cat?: DailyRiddleCat;
  prompt?: string;
  extra?: string;
  visual?: RiddleVisual;
  /** Shown after the first wrong try. */
  hint?: string;
  guesses?: string[];
  answer?: string;
  why?: string;
}

/** A kid's champion riddle as the parent sees it (2.6.3+): once it unlocked today. */
export interface ParentChampionRiddleKid {
  kidId: string;
  date: string;
  /** `open`: unlocked, not solved yet (maybe some wrong tries). */
  status: Exclude<ChampionRiddleStatus, 'locked'>;
  id: string;
  track: RiddleTrack;
  cat: DailyRiddleCat;
  prompt: string;
  extra?: string;
  visual?: RiddleVisual;
  points: number;
  attempts: number;
  maxAttempts: number;
  /** Every typed try, in order. */
  guesses: string[];
  kid?: { displayName: string; avatar: string };
  /** Only once the kid is done (won or out of tries), like the daily riddles. */
  answer?: string;
  why?: string;
}

/** This week's riddle scores in the family (week starts Sunday, UTC dates). */
export interface RiddleBoardKid {
  kidId: string;
  displayName: string;
  avatar: string;
  /** Riddles solved this week (daily + champion). */
  solved: number;
  champions: number;
  /** Days in a row (ending today or yesterday) with at least one solved riddle. */
  streak: number;
  bestStreak: number;
}

export interface RiddleBoard {
  weekStart: string;
  kids: RiddleBoardKid[];
}

export interface ParentDailyRiddleKid {
  kidId: string;
  /** The riddle's day: today, or an earlier day for a pending appeal (up to RIDDLE_APPEAL_DAYS back). */
  date: string;
  slot?: RiddleTrack;
  id: string;
  cat: DailyRiddleCat;
  prompt: string;
  extra?: string;
  visual?: RiddleVisual;
  points: number;
  status: DailyRiddlePlayStatus;
  kid?: { displayName: string; avatar: string };
  /** Kid's submitted answer, present on an appeal. */
  guess?: string;
  appeal?: DailyRiddleAppeal;
  why?: string;
  answer?: string;
}

export function normalizeRiddleGuess(value: string): string {
  return value
    .trim()
    .replace(/[״"׳'`]/g, '')
    .replace(/[−–—]/g, '-')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function riddleGuessMatches(entry: DailyRiddleEntry, guess: string): boolean {
  const normalized = normalizeRiddleGuess(guess);
  if (!normalized) return false;
  const answers = [entry.answer, ...(entry.alts ?? [])].map(normalizeRiddleGuess);
  return answers.includes(normalized);
}

export function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const arr = [...items];
  let s = seed >>> 0 || 1;
  for (let i = arr.length - 1; i > 0; i -= 1) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    const current = arr[i];
    arr[i] = arr[j] as T;
    arr[j] = current as T;
  }
  return arr;
}

/**
 * Riddle content lives in the database (collection `contentriddles`, managed through the admin API).
 * Seed files: content/riddles/*.json at the repo root.
 */
