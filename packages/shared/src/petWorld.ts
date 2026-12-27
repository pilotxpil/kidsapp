/**
 * Piko's world (2.8): what keeps the pet fun after the last stage.
 * Levels never end, 3D mini games pay sparkles (a pet-only currency: it never turns into coins, so
 * playing cannot buy real-life rewards), and sparkles buy characters, places and gear.
 * Server and app share these rules.
 */

import type { PetRoom } from './petRoom';

// ---------------------------------------------------------------- characters & places

export type PetCharId = 'star' | 'cat' | 'bunny' | 'dino' | 'robot' | 'dragon' | 'unicorn' | 'alien';

export interface PetCharDef {
  id: PetCharId;
  /** What it is ("חתול"), and the name it gets until the kid renames it. */
  name: string;
  defaultName: string;
  tagline: string;
  /** Sparkles. 0 = everyone has it. */
  cost: number;
  /** Pet level needed to buy it. */
  level: number;
  color: string;
}

export const PET_CHARS: PetCharDef[] = [
  { id: 'star', name: 'כוכב', defaultName: 'פיקו', tagline: 'החבר הראשון', cost: 0, level: 1, color: '#FFC93A' },
  { id: 'cat', name: 'חתול', defaultName: 'מיצי', tagline: 'שובב וסקרן', cost: 150, level: 2, color: '#FF9F45' },
  { id: 'bunny', name: 'ארנב', defaultName: 'קפיצי', tagline: 'לא מפסיק לקפוץ', cost: 200, level: 3, color: '#D9C8FF' },
  { id: 'dino', name: 'דינוזאור', defaultName: 'דינו', tagline: 'שואג אבל חמוד', cost: 300, level: 5, color: '#5FCF6B' },
  { id: 'robot', name: 'רובוט', defaultName: 'ביפ', tagline: 'ביפ בופ ביפ', cost: 400, level: 7, color: '#7FB8E8' },
  { id: 'dragon', name: 'דרקון', defaultName: 'להבי', tagline: 'עם כנפיים אמיתיות', cost: 550, level: 10, color: '#F0525F' },
  { id: 'unicorn', name: 'חד־קרן', defaultName: 'קשתי', tagline: 'רעמה בצבעי הקשת', cost: 550, level: 10, color: '#FFF3FA' },
  { id: 'alien', name: 'חייזר', defaultName: 'זיגי', tagline: 'הגיע מכוכב אחר', cost: 800, level: 15, color: '#4FD9B8' },
];
export const PET_CHAR_BY_ID = Object.fromEntries(PET_CHARS.map((c) => [c.id, c])) as Record<PetCharId, PetCharDef>;

export type PetPlaceId = 'home' | 'room' | 'snow' | 'soccer' | 'castle' | 'disco';

export interface PetPlaceDef {
  id: PetPlaceId;
  name: string;
  cost: number;
  level: number;
}

/** Where the pet lives. `home` is the island of the kid's own world theme. */
export const PET_PLACES: PetPlaceDef[] = [
  { id: 'home', name: 'האי שלי', cost: 0, level: 1 },
  { id: 'room', name: 'החדר שלי', cost: 0, level: 1 },
  { id: 'snow', name: 'ארץ השלג', cost: 180, level: 3 },
  { id: 'soccer', name: 'אצטדיון', cost: 260, level: 6 },
  { id: 'castle', name: 'הטירה', cost: 380, level: 10 },
  { id: 'disco', name: 'מסיבת דיסקו', cost: 500, level: 14 },
];
export const PET_PLACE_BY_ID = Object.fromEntries(PET_PLACES.map((p) => [p.id, p])) as Record<PetPlaceId, PetPlaceDef>;

// ---------------------------------------------------------------- endless levels

const LEVEL_STEP_MAX = 150;

/** Pet XP to go from `level` to the next one; grows, then stays flat so levels never dry up. */
export function petLevelCost(level: number): number {
  return Math.min(20 + 6 * (level - 1), LEVEL_STEP_MAX);
}

export interface PetLevelInfo {
  level: number;
  /** XP into this level, and XP this level needs. */
  into: number;
  need: number;
}

/** The old last stage ("אגדה", 400 XP) is level 10. */
export function petLevelFor(xp: number): PetLevelInfo {
  let level = 1;
  let left = Math.max(0, Math.floor(xp));
  while (petLevelCost(level) < LEVEL_STEP_MAX && left >= petLevelCost(level)) {
    left -= petLevelCost(level);
    level += 1;
  }
  if (petLevelCost(level) === LEVEL_STEP_MAX) {
    level += Math.floor(left / LEVEL_STEP_MAX);
    left %= LEVEL_STEP_MAX;
  }
  return { level, into: left, need: petLevelCost(level) };
}

export type PetRankId = 'legend' | 'fire' | 'ice' | 'thunder' | 'rainbow' | 'cosmic';

export interface PetRankDef {
  id: PetRankId;
  level: number;
  name: string;
  color: string;
}

/** Ranks past the last stage. Each one gives the pet its own glowing aura. */
export const PET_RANKS: PetRankDef[] = [
  { id: 'legend', level: 10, name: 'אגדה', color: '#FFC93A' },
  { id: 'fire', level: 15, name: 'אגדת אש', color: '#FF6A2B' },
  { id: 'ice', level: 20, name: 'אגדת קרח', color: '#5FD4FF' },
  { id: 'thunder', level: 30, name: 'אגדת ברק', color: '#8E6BFF' },
  { id: 'rainbow', level: 40, name: 'אגדת קשת', color: '#FF6FB5' },
  { id: 'cosmic', level: 50, name: 'אגדה קוסמית', color: '#4B3BFF' },
];

export interface PetRank {
  id: PetRankId;
  name: string;
  color: string;
}

/** The rank at a level, or null below legend. Past level 50 a star is added every 10 levels. */
export function petRankFor(level: number): PetRank | null {
  let rank: PetRankDef | null = null;
  for (const r of PET_RANKS) if (level >= r.level) rank = r;
  if (!rank) return null;
  const stars = rank.id === 'cosmic' ? Math.floor((level - rank.level) / 10) : 0;
  return { id: rank.id, color: rank.color, name: stars ? `${rank.name} ★${stars}` : rank.name };
}

export function petNextRank(level: number): { level: number; name: string } {
  const next = PET_RANKS.find((r) => r.level > level);
  if (next) return { level: next.level, name: next.name };
  const at = Math.floor(level / 10) * 10 + 10;
  return { level: at, name: petRankFor(at)!.name };
}

/** Every level is a gift of sparkles; every 5th also hides a surprise item. */
export const PET_LEVEL_SPARKLES = 30;
export const PET_SURPRISE_EVERY = 5;
/** Instead of the surprise once the kid owns every item. */
export const PET_SURPRISE_SPARKLES = 120;

export interface PetGift {
  level: number;
  sparkles: number;
  /** Item id of the surprise. */
  itemId?: string;
}

// ---------------------------------------------------------------- tricks

export type PetTrickId = 'wave' | 'spin' | 'dance' | 'flip' | 'fly' | 'ninja';

export interface PetTrickDef {
  id: PetTrickId;
  name: string;
  emoji: string;
  level: number;
}

export const PET_TRICKS: PetTrickDef[] = [
  { id: 'wave', name: 'שלום', emoji: '👋', level: 1 },
  { id: 'spin', name: 'סיבוב', emoji: '🌀', level: 2 },
  { id: 'dance', name: 'ריקוד', emoji: '🕺', level: 4 },
  { id: 'flip', name: 'סלטה', emoji: '🤸', level: 7 },
  { id: 'ninja', name: 'נינג׳ה', emoji: '🥷', level: 12 },
  { id: 'fly', name: 'טיסה', emoji: '🚀', level: 16 },
];

// ---------------------------------------------------------------- games

export type PetGameId = 'run' | 'jump' | 'catch' | 'gates';

export interface PetGameDef {
  id: PetGameId;
  name: string;
  tagline: string;
  how: string;
  /** Word after the score ("320 מטר"). */
  unit: string;
}

export const PET_GAMES: PetGameDef[] = [
  { id: 'run', name: 'המרוץ הגדול', tagline: 'רצים, מתחמקים ואוספים', how: 'החליקו לצדדים כדי לעבור מסלול, למעלה כדי לקפוץ ולמטה כדי להתכופף', unit: 'מטר' },
  { id: 'jump', name: 'קופצים לחלל', tagline: 'כמה גבוה תגיעו?', how: 'גררו את האצבע ימינה ושמאלה כדי לנחות על העננים', unit: 'מטר' },
  { id: 'catch', name: 'גשם של אוכל', tagline: 'תופסים הכול, חוץ מגרביים', how: 'גררו את האצבע כדי לתפוס אוכל. להיזהר מגרביים מסריחות!', unit: 'נקודות' },
  { id: 'gates', name: 'שערי החכמה', tagline: 'רצים בשער עם התשובה הנכונה', how: 'פותרים את התרגיל ומחליקים לצדדים אל השער עם התשובה הנכונה', unit: 'נקודות' },
];
export const PET_GAME_IDS: PetGameId[] = PET_GAMES.map((g) => g.id);
/** Daily score missions pick only from these: apps before 2.9 don't know the gates game. */
export const PET_MISSION_GAMES = ['run', 'jump', 'catch'] as const;

/** Kids can play as much as the parents allow; past these daily caps a game is only for the record. */
export const PET_GAME_SPARKLES_PER_RUN = 50;
export const PET_GAME_SPARKLES_PER_DAY = 150;
export const PET_GAME_XP = 4;
export const PET_GAME_XP_PER_DAY = 24;
/** A run shorter than this pays nothing. */
export const PET_GAME_MIN_SECONDS = 8;
/** Highest believable score per second of play, per game (anything above is clamped). */
export const PET_GAME_MAX_RATE: Record<PetGameId, number> = { run: 30, jump: 25, catch: 40, gates: 15 };

export type PetBoostId = 'shield' | 'magnet' | 'double';

/** One-run helpers, paid in sparkles when the run is reported. */
export const PET_BOOSTS: Array<{ id: PetBoostId; name: string; emoji: string; cost: number }> = [
  { id: 'shield', name: 'מגן', emoji: '🛡️', cost: 10 },
  { id: 'magnet', name: 'מגנט', emoji: '🧲', cost: 10 },
  { id: 'double', name: 'נצנצים ×2', emoji: '✨', cost: 15 },
];

export interface PetRunReport {
  game: PetGameId;
  score: number;
  /** Sparkles picked up in the run. */
  sparkles: number;
  seconds: number;
  boosts?: PetBoostId[];
}

export interface PetBoardRow {
  kidId: string;
  name: string;
  char: PetCharId;
  score: number;
}

/** This week's best score per kid in the family, for each game (Sunday to Saturday). */
export type PetFamilyBoard = Record<PetGameId, PetBoardRow[]>;

// ---------------------------------------------------------------- daily missions

export type PetMissionKind = 'learn' | 'feed' | 'plays' | 'collect' | 'all_games' | 'run' | 'jump' | 'catch';

export interface PetMission {
  id: PetMissionKind;
  target: number;
  progress: number;
  done: boolean;
}

export const PET_MISSION_SPARKLES = 20;
/** Bonus for finishing all three. */
export const PET_MISSIONS_BONUS_SPARKLES = 30;
export const PET_MISSIONS_BONUS_XP = 10;

export function petMissionText(m: Pick<PetMission, 'id' | 'target'>): string {
  switch (m.id) {
    case 'learn':
      return 'נצחו בחידה, במילה הסודית או בשיעור';
    case 'feed':
      return 'האכילו את החבר שלכם';
    case 'plays':
      return `שחקו ${m.target} משחקים`;
    case 'collect':
      return `אספו ${m.target} נצנצים במשחקים`;
    case 'all_games':
      return 'שחקו בשלושה משחקים שונים';
    case 'run':
      return `רוצו ${m.target} מטר במרוץ אחד`;
    case 'jump':
      return `קפצו לגובה ${m.target} מטר`;
    case 'catch':
      return `הגיעו ל-${m.target} נקודות בגשם האוכל`;
  }
}

/** Starting goal for a kid who never played that game; later goals follow the kid's own record. */
const FIRST_GOAL: Record<PetGameId, number> = { run: 150, jump: 60, catch: 80, gates: 50 };

export function petScoreGoal(game: PetGameId, best: number): number {
  const goal = Math.max(FIRST_GOAL[game], best * 0.6);
  return Math.round(goal / 10) * 10;
}

// ---------------------------------------------------------------- payloads

export interface KidPetWorld {
  level: number;
  levelXp: number;
  levelNeed: number;
  rank: PetRank | null;
  nextRank: { level: number; name: string };
  sparkles: number;
  char: PetCharId;
  chars: PetCharId[];
  place: PetPlaceId;
  places: PetPlaceId[];
  /** Levels whose gift is still closed. */
  giftsWaiting: number;
  missions: PetMission[];
  best: Record<PetGameId, number>;
  /** Sparkles the games can still pay today. */
  gameSparklesLeft: number;
  /** Parents can close the games. */
  gamesEnabled: boolean;
  /** 2.9: the kid's own room, and the furniture they have. */
  room?: PetRoom;
  furniture?: string[];
}

export interface PetRunResult {
  score: number;
  best: number;
  newRecord: boolean;
  sparklesEarned: number;
  xpEarned: number;
  /** Missions this run finished, and whether it completed all three. */
  missionsDone: PetMissionKind[];
  allMissionsDone: boolean;
}
