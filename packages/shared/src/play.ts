/**
 * Kid "play" layer (2.5): sticker album, Piko the pet, the secret-word game, the daily mini lesson
 * and the first-week quest. Server and app share these shapes and rules.
 */
import type { PublicLearningActivity } from './learning';
import type { PlayHubFamily } from './family';
import type { KidPetWorld } from './petWorld';

// ---------------------------------------------------------------- stickers

export type StickerRarity = 'common' | 'rare' | 'epic';

export interface StickerDef {
  id: string;
  emoji: string;
  name: string;
  rarity: StickerRarity;
}

export interface StickerSetDef {
  id: string;
  title: string;
  /** Cover emoji for the album tab. */
  emoji: string;
  /** Card color in the album. */
  color: string;
  /** Coins for completing the set (paid once). */
  bonus: number;
  /** Seasonal set: drops only while that riddle event runs (see RIDDLE_EVENTS). */
  event?: string;
  /** Which album the set belongs to (1 = the first five sets). Albums open one after the other. */
  volume: number;
  stickers: StickerDef[];
}

const set = (
  id: string,
  title: string,
  emoji: string,
  color: string,
  stickers: Array<[string, string, StickerRarity]>,
  extra: { bonus?: number; event?: string; volume?: number } = {}
): StickerSetDef => ({
  id,
  title,
  emoji,
  color,
  bonus: extra.bonus ?? 50,
  volume: extra.volume ?? 1,
  ...(extra.event ? { event: extra.event } : {}),
  stickers: stickers.map(([emoji, name, rarity], i) => ({ id: `${id}-${i + 1}`, emoji, name, rarity })),
});

export const STICKER_SETS: StickerSetDef[] = [
  set('ocean', 'מתחת לים', '🐠', '#3EC7F4', [
    ['🐠', 'דג טרופי', 'common'],
    ['🐙', 'תמנון', 'common'],
    ['🦀', 'סרטן', 'common'],
    ['🐚', 'צדף', 'common'],
    ['🪼', 'מדוזה', 'common'],
    ['🐬', 'דולפין', 'rare'],
    ['🦈', 'כריש', 'rare'],
    ['🐳', 'לווייתן', 'epic'],
  ]),
  set('space', 'החלל', '🚀', '#7B61FF', [
    ['🌙', 'ירח', 'common'],
    ['⭐', 'כוכב', 'common'],
    ['🪐', 'שבתאי', 'common'],
    ['☄️', 'שביט', 'common'],
    ['🛰️', 'לוויין', 'common'],
    ['🚀', 'חללית', 'rare'],
    ['👽', 'חייזר', 'rare'],
    ['🌌', 'גלקסיה', 'epic'],
  ]),
  set('jungle', 'הג׳ונגל', '🦁', '#2DBE6C', [
    ['🐒', 'קוף', 'common'],
    ['🦜', 'תוכי', 'common'],
    ['🐸', 'צפרדע', 'common'],
    ['🐍', 'נחש', 'common'],
    ['🐘', 'פיל', 'common'],
    ['🐯', 'נמר', 'rare'],
    ['🦁', 'אריה', 'rare'],
    ['🦖', 'דינוזאור', 'epic'],
  ]),
  set('sweets', 'ארץ הממתקים', '🍭', '#FF6FB5', [
    ['🍭', 'סוכרייה על מקל', 'common'],
    ['🍩', 'דונאט', 'common'],
    ['🧁', 'קאפקייק', 'common'],
    ['🍪', 'עוגייה', 'common'],
    ['🍦', 'גלידה', 'common'],
    ['🍫', 'שוקולד', 'rare'],
    ['🎂', 'עוגת יום הולדת', 'rare'],
    ['🦄', 'חד־קרן מסוכר', 'epic'],
  ]),
  set('sports', 'אלופי הספורט', '⚽', '#FF8A3D', [
    ['⚽', 'כדורגל', 'common'],
    ['🏀', 'כדורסל', 'common'],
    ['🎾', 'טניס', 'common'],
    ['🏓', 'פינג־פונג', 'common'],
    ['🛹', 'סקייטבורד', 'common'],
    ['🥊', 'כפפת אגרוף', 'rare'],
    ['🥇', 'מדליית זהב', 'rare'],
    ['🏆', 'גביע האלופים', 'epic'],
  ]),
  set(
    'hanukkah',
    'חנוכה',
    '🕎',
    '#2F6BFF',
    [
      ['🕯️', 'נר', 'common'],
      ['🍩', 'סופגנייה', 'common'],
      ['🪙', 'מטבע שוקולד', 'common'],
      ['🥔', 'לביבה', 'common'],
      ['🫒', 'פך השמן', 'common'],
      ['🛡️', 'מגן המכבים', 'rare'],
      ['✨', 'נס גדול', 'rare'],
      ['🕎', 'חנוכייה', 'epic'],
    ],
    { bonus: 80, event: 'hanukkah' }
  ),
  // ---- seasonal
  set(
    'tubishvat',
    'ט״ו בשבט',
    '🌳',
    '#5DAA3F',
    [
      ['🌱', 'שתיל', 'common'],
      ['🍇', 'ענבים', 'common'],
      ['🫒', 'זיתים', 'common'],
      ['🌾', 'שיבולים', 'common'],
      ['🥜', 'בוטנים', 'common'],
      ['🌳', 'עץ ענק', 'rare'],
      ['🍯', 'דבש תמרים', 'rare'],
      ['🌸', 'שקדייה פורחת', 'epic'],
    ],
    { bonus: 80, event: 'tubishvat' }
  ),
  set(
    'purim',
    'פורים',
    '🎭',
    '#D94FB2',
    [
      ['🥁', 'רעשן', 'common'],
      ['🎁', 'משלוח מנות', 'common'],
      ['🎭', 'מסכות', 'common'],
      ['🍬', 'ממתקים', 'common'],
      ['🎉', 'קונפטי', 'common'],
      ['🤡', 'ליצן', 'rare'],
      ['🦸', 'גיבור־על', 'rare'],
      ['👑', 'הכתר של אסתר', 'epic'],
    ],
    { bonus: 80, event: 'purim' }
  ),
  // ---- album 2
  set(
    'farm',
    'החווה',
    '🐮',
    '#7BC74D',
    [
      ['🐮', 'פרה', 'common'],
      ['🐔', 'תרנגולת', 'common'],
      ['🐑', 'כבשה', 'common'],
      ['🐷', 'חזרזיר', 'common'],
      ['🐴', 'סוס', 'common'],
      ['🦆', 'ברווז', 'rare'],
      ['🚜', 'טרקטור', 'rare'],
      ['🦚', 'טווס', 'epic'],
    ],
    { volume: 2 }
  ),
  set(
    'wheels',
    'על גלגלים',
    '🏎️',
    '#FF5A5A',
    [
      ['🚗', 'מכונית', 'common'],
      ['🚌', 'אוטובוס', 'common'],
      ['🚲', 'אופניים', 'common'],
      ['🛴', 'קורקינט', 'common'],
      ['🚕', 'מונית', 'common'],
      ['🚒', 'כבאית', 'rare'],
      ['🚓', 'ניידת משטרה', 'rare'],
      ['🏎️', 'מכונית מרוץ', 'epic'],
    ],
    { volume: 2 }
  ),
  set(
    'music',
    'הלהקה',
    '🎸',
    '#A45CFF',
    [
      ['🥁', 'תוף', 'common'],
      ['🎹', 'פסנתר', 'common'],
      ['🎺', 'חצוצרה', 'common'],
      ['🎤', 'מיקרופון', 'common'],
      ['🎧', 'אוזניות', 'common'],
      ['🎻', 'כינור', 'rare'],
      ['🎷', 'סקסופון', 'rare'],
      ['🎸', 'גיטרה חשמלית', 'epic'],
    ],
    { volume: 2 }
  ),
  set(
    'garden',
    'הגינה הסודית',
    '🌻',
    '#F5A623',
    [
      ['🐝', 'דבורה', 'common'],
      ['🐞', 'חיפושית', 'common'],
      ['🐌', 'חילזון', 'common'],
      ['🐛', 'זחל', 'common'],
      ['🌻', 'חמנייה', 'common'],
      ['🦋', 'פרפר', 'rare'],
      ['🦔', 'קיפוד', 'rare'],
      ['🌈', 'קשת בענן', 'epic'],
    ],
    { volume: 2 }
  ),
  set(
    'kitchen',
    'המסעדה',
    '🍕',
    '#E8743B',
    [
      ['🍕', 'פיצה', 'common'],
      ['🍔', 'המבורגר', 'common'],
      ['🍟', 'צ׳יפס', 'common'],
      ['🌮', 'טאקו', 'common'],
      ['🥨', 'בייגלה', 'common'],
      ['🍣', 'סושי', 'rare'],
      ['🥞', 'פנקייק', 'rare'],
      ['👨‍🍳', 'שף ראשי', 'epic'],
    ],
    { volume: 2 }
  ),
  // ---- album 3
  set(
    'polar',
    'ארץ הקרח',
    '🐧',
    '#5BB8E8',
    [
      ['🐧', 'פינגווין', 'common'],
      ['⛄', 'איש שלג', 'common'],
      ['❄️', 'פתית שלג', 'common'],
      ['🧣', 'צעיף', 'common'],
      ['🛷', 'מזחלת', 'common'],
      ['🐻', 'דוב', 'rare'],
      ['⛷️', 'גולש שלג', 'rare'],
      ['🏔️', 'הר מושלג', 'epic'],
    ],
    { volume: 3 }
  ),
  set(
    'castle',
    'הממלכה',
    '🏰',
    '#C2578F',
    [
      ['🗝️', 'מפתח עתיק', 'common'],
      ['📜', 'מגילה', 'common'],
      ['🛡️', 'מגן', 'common'],
      ['🏹', 'חץ וקשת', 'common'],
      ['🐎', 'סוס מלכותי', 'common'],
      ['👸', 'נסיכה', 'rare'],
      ['🤴', 'נסיך', 'rare'],
      ['🏰', 'ארמון', 'epic'],
    ],
    { volume: 3 }
  ),
  set(
    'magic',
    'עולם הקסם',
    '🔮',
    '#6A4BD8',
    [
      ['🎩', 'כובע קוסם', 'common'],
      ['🃏', 'קלף קסמים', 'common'],
      ['🧪', 'שיקוי', 'common'],
      ['🦉', 'ינשוף חכם', 'common'],
      ['🔮', 'כדור בדולח', 'common'],
      ['🧚', 'פיה', 'rare'],
      ['🧙', 'קוסם', 'rare'],
      ['🐉', 'דרקון', 'epic'],
    ],
    { volume: 3 }
  ),
  set(
    'desert',
    'המדבר',
    '🐪',
    '#D9A441',
    [
      ['🐪', 'גמל', 'common'],
      ['🌵', 'קקטוס', 'common'],
      ['🦎', 'לטאה', 'common'],
      ['🌞', 'שמש', 'common'],
      ['⛺', 'אוהל', 'common'],
      ['🦂', 'עקרב', 'rare'],
      ['🦅', 'נשר', 'rare'],
      ['🏜️', 'נווה מדבר', 'epic'],
    ],
    { volume: 3 }
  ),
  set(
    'funfair',
    'הלונה פארק',
    '🎡',
    '#FF5FA2',
    [
      ['🎈', 'בלון', 'common'],
      ['🍿', 'פופקורן', 'common'],
      ['🎠', 'קרוסלה', 'common'],
      ['🎯', 'קליעה למטרה', 'common'],
      ['🎪', 'קרקס', 'common'],
      ['🎡', 'גלגל ענק', 'rare'],
      ['🤹', 'להטוטן', 'rare'],
      ['🎢', 'רכבת הרים', 'epic'],
    ],
    { volume: 3 }
  ),
  // ---- album 4
  set(
    'lab',
    'המעבדה',
    '🔬',
    '#1FA98C',
    [
      ['🔬', 'מיקרוסקופ', 'common'],
      ['🧲', 'מגנט', 'common'],
      ['🔋', 'סוללה', 'common'],
      ['💡', 'נורה', 'common'],
      ['🧬', 'דנ״א', 'common'],
      ['🔭', 'טלסקופ', 'rare'],
      ['🧠', 'מוח', 'rare'],
      ['🤖', 'רובוט', 'epic'],
    ],
    { volume: 4 }
  ),
  set(
    'heroes',
    'גיבורים אמיתיים',
    '🚑',
    '#3F7BE0',
    [
      ['👩‍🏫', 'מורה', 'common'],
      ['👷', 'בנאי', 'common'],
      ['👩‍🌾', 'חקלאית', 'common'],
      ['👨‍⚕️', 'רופא', 'common'],
      ['👮', 'שוטר', 'common'],
      ['👨‍🚒', 'כבאי', 'rare'],
      ['👩‍✈️', 'טייסת', 'rare'],
      ['👩‍🚀', 'אסטרונאוטית', 'epic'],
    ],
    { volume: 4 }
  ),
  set(
    'sky',
    'בשמיים',
    '✈️',
    '#4DA3FF',
    [
      ['☁️', 'ענן', 'common'],
      ['🪁', 'עפיפון', 'common'],
      ['🐦', 'ציפור', 'common'],
      ['✈️', 'מטוס', 'common'],
      ['🚁', 'מסוק', 'common'],
      ['🪂', 'מצנח', 'rare'],
      ['⚡', 'ברק', 'rare'],
      ['🛸', 'צלחת מעופפת', 'epic'],
    ],
    { volume: 4 }
  ),
  set(
    'art',
    'הסטודיו',
    '🎨',
    '#FF7E67',
    [
      ['🖍️', 'צבע פנדה', 'common'],
      ['✂️', 'מספריים', 'common'],
      ['🧵', 'חוט ומחט', 'common'],
      ['🧶', 'כדור צמר', 'common'],
      ['📷', 'מצלמה', 'common'],
      ['🎭', 'תיאטרון', 'rare'],
      ['🎬', 'קולנוע', 'rare'],
      ['🎨', 'יצירת מופת', 'epic'],
    ],
    { volume: 4 }
  ),
  set(
    'treasure',
    'אי המטמון',
    '🏝️',
    '#1E9FB3',
    [
      ['🧭', 'מצפן', 'common'],
      ['🗺️', 'מפת אוצר', 'common'],
      ['⚓', 'עוגן', 'common'],
      ['🥥', 'קוקוס', 'common'],
      ['🌴', 'דקל', 'common'],
      ['⛵', 'מפרשית', 'rare'],
      ['💰', 'שק מטבעות', 'rare'],
      ['💎', 'יהלום', 'epic'],
    ],
    { volume: 4 }
  ),
];

/** The albums, in order. The next one opens once enough of the current one was found. */
export const STICKER_VOLUMES: Array<{ volume: number; title: string }> = [
  { volume: 1, title: 'האלבום הראשון' },
  { volume: 2, title: 'האלבום השני' },
  { volume: 3, title: 'האלבום השלישי' },
  { volume: 4, title: 'האלבום הרביעי' },
];

/** Different stickers of an album (out of 40) that open the next one. */
export const STICKER_VOLUME_UNLOCK = 32;

/** Highest album open to a kid. Derived from what they own, so nothing is stored. */
export function openStickerVolume(has: (stickerId: string) => boolean): number {
  let open = 1;
  while (open < STICKER_VOLUMES.length) {
    const own = STICKER_SETS.filter((s) => !s.event && s.volume === open).reduce((n, s) => n + s.stickers.filter((st) => has(st.id)).length, 0);
    if (own < STICKER_VOLUME_UNLOCK) break;
    open += 1;
  }
  return open;
}

/** This many of the same sticker turn it gold, which pays sparkles (never coins). */
export const STICKER_GOLD_COUNT = 5;
export const STICKER_GOLD_SPARKLES = 15;

export const STICKER_BY_ID: Record<string, StickerDef & { setId: string }> = Object.fromEntries(
  STICKER_SETS.flatMap((s) => s.stickers.map((st) => [st.id, { ...st, setId: s.id }]))
);

export const STICKER_RARITY_LABELS: Record<StickerRarity, string> = { common: 'רגילה', rare: 'נדירה', epic: 'אגדית' };

/** Coins for a sticker the kid already has. */
export const STICKER_DUPLICATE_COINS = 3;

/** What earned the sticker; sets the odds (champion and quest drops are never common). */
export type StickerSource = 'riddle' | 'word' | 'lesson' | 'champion' | 'quest';

export interface StickerDrop {
  stickerId: string;
  setId: string;
  emoji: string;
  name: string;
  rarity: StickerRarity;
  isNew: boolean;
  /** How many of this sticker the kid has now. */
  count: number;
  duplicateCoins?: number;
  /** The drop finished a set: its bonus was paid. */
  setCompleted?: { setId: string; title: string; bonus: number };
  /** This copy turned the sticker gold: sparkles paid. */
  goldSparkles?: number;
  /** This sticker opened the next album. */
  openedVolume?: number;
}

export interface AlbumSticker extends StickerDef {
  count: number;
}

export interface AlbumSet {
  id: string;
  title: string;
  emoji: string;
  color: string;
  bonus: number;
  event?: string;
  volume?: number;
  owned: number;
  total: number;
  complete: boolean;
  stickers: AlbumSticker[];
}

export interface KidStickerAlbum {
  sets: AlbumSet[];
  owned: number;
  total: number;
  /** Stickers that turned gold. */
  gold?: number;
  /** The next album and how many more stickers of the current one open it. */
  next?: { volume: number; left: number };
}

// ---------------------------------------------------------------- Piko the pet

export interface PetStageDef {
  stage: number;
  name: string;
  /** Pet XP needed to reach this stage. */
  xp: number;
}

export const PET_STAGES: PetStageDef[] = [
  { stage: 0, name: 'ביצה', xp: 0 },
  { stage: 1, name: 'תינוק', xp: 30 },
  { stage: 2, name: 'ילד', xp: 100 },
  { stage: 3, name: 'גיבור', xp: 220 },
  { stage: 4, name: 'אגדה', xp: 400 },
];

export const PET_FEED_COST = 10;
export const PET_FEEDS_PER_DAY = 3;
export const PET_MAX_NAME = 14;
export const PET_DEFAULT_NAME = 'פיקו';

/** Pet XP for each kind of daily success. */
export const PET_XP = { feed: 8, play: 5, riddle: 6, word: 6, lesson: 6, champion: 10 } as const;
export type PetXpSource = keyof typeof PET_XP;

export type PetMood = 'happy' | 'hungry' | 'sad' | 'excited';

export type PetItemSlot = 'hat' | 'color' | 'acc';

export interface PetItemDef {
  id: string;
  slot: PetItemSlot;
  name: string;
  cost: number;
  /** Paid in sparkles (earned in Piko's games) instead of coins. */
  sparkles?: boolean;
  /** Premium (and founder) families only. */
  premium?: boolean;
  /** Body color for `color` items. */
  color?: string;
  /** Costume of a seasonal event (RIDDLE_EVENTS id): sold only while it runs, kept forever. */
  event?: string;
}

/** Piko's shop: hats, body colors and accessories, bought with coins or sparkles. Drawn in 3D by the app (lib/pet3d/items.ts). */
export const PET_ITEMS: PetItemDef[] = [
  { id: 'hat-party', slot: 'hat', name: 'כובע מסיבה', cost: 40 },
  { id: 'hat-beanie', slot: 'hat', name: 'כובע צמר', cost: 50 },
  { id: 'hat-cap', slot: 'hat', name: 'כובע מצחייה', cost: 60 },
  { id: 'hat-flowers', slot: 'hat', name: 'זר פרחים', cost: 80 },
  { id: 'hat-wizard', slot: 'hat', name: 'כובע קוסם', cost: 150, premium: true },
  { id: 'hat-pirate', slot: 'hat', name: 'כובע פיראט', cost: 150, premium: true },
  { id: 'color-pink', slot: 'color', name: 'ורוד', cost: 60, color: '#FF9AD0' },
  { id: 'color-mint', slot: 'color', name: 'מנטה', cost: 60, color: '#72E3B6' },
  { id: 'color-sky', slot: 'color', name: 'תכלת', cost: 60, color: '#86D6FF' },
  { id: 'color-lilac', slot: 'color', name: 'לילך', cost: 80, color: '#C7A9FF' },
  { id: 'color-fire', slot: 'color', name: 'אש', cost: 150, premium: true, color: '#FF7B42' },
  { id: 'color-galaxy', slot: 'color', name: 'גלקסיה', cost: 150, premium: true, color: '#6A7BFF' },
  { id: 'acc-glasses', slot: 'acc', name: 'משקפי שמש', cost: 50 },
  { id: 'acc-bow', slot: 'acc', name: 'פפיון', cost: 50 },
  { id: 'acc-scarf', slot: 'acc', name: 'צעיף', cost: 70 },
  { id: 'acc-headphones', slot: 'acc', name: 'אוזניות', cost: 120, premium: true },
  // 2.8: bought with sparkles, 3D only (older apps ignore ids they don't know)
  { id: 'hat-chef', slot: 'hat', name: 'כובע שף', cost: 90, sparkles: true },
  { id: 'hat-viking', slot: 'hat', name: 'קסדת ויקינג', cost: 160, sparkles: true },
  { id: 'hat-propeller', slot: 'hat', name: 'כובע פרופלור', cost: 220, sparkles: true },
  { id: 'hat-halo', slot: 'hat', name: 'הילה', cost: 350, sparkles: true },
  { id: 'acc-medal', slot: 'acc', name: 'מדליה', cost: 100, sparkles: true },
  { id: 'acc-wings', slot: 'acc', name: 'כנפיים', cost: 260, sparkles: true },
  { id: 'acc-jetpack', slot: 'acc', name: 'תרמיל סילון', cost: 400, sparkles: true },
  // Purim costumes
  { id: 'hat-cowboy', slot: 'hat', name: 'כובע קאובוי', cost: 120, sparkles: true, event: 'purim' },
  { id: 'hat-clown', slot: 'hat', name: 'פאת ליצן', cost: 90, sparkles: true, event: 'purim' },
  { id: 'hat-haman', slot: 'hat', name: 'כובע אוזן המן', cost: 80, sparkles: true, event: 'purim' },
  { id: 'acc-mask', slot: 'acc', name: 'מסכת גיבור', cost: 80, sparkles: true, event: 'purim' },
];

export const PET_ITEM_BY_ID: Record<string, PetItemDef> = Object.fromEntries(PET_ITEMS.map((i) => [i.id, i]));

export const PET_SLOT_LABELS: Record<PetItemSlot, string> = { hat: 'כובעים', color: 'צבעים', acc: 'אביזרים' };

export type PetEquipped = Partial<Record<PetItemSlot, string>>;

export interface KidPet {
  name: string;
  /** Parent switched the shop off, and coins left in this week's shop budget (null = no limit). */
  shopEnabled: boolean;
  shopBudgetLeft: number | null;
  /** Owned shop items and what is worn in each slot. */
  owned: string[];
  equipped: PetEquipped;
  /** Whether the family can buy premium items. */
  premium: boolean;
  stage: number;
  stageName: string;
  xp: number;
  /** XP where the current stage started and where the next one starts (null at the last stage). */
  stageXp: number;
  nextStageXp: number | null;
  fullness: number;
  joy: number;
  mood: PetMood;
  feedCost: number;
  feedsLeftToday: number;
  canPlayToday: boolean;
  /** 2.8: endless levels, sparkles, characters, places, games and missions. */
  world: KidPetWorld;
}

export interface PetActionResult {
  pet: KidPet;
  /** Set when the action made the pet grow. */
  grewTo?: number;
  points?: number;
  level?: number;
  xp?: number;
}

export function petStageFor(xp: number): PetStageDef {
  let current = PET_STAGES[0]!;
  for (const s of PET_STAGES) if (xp >= s.xp) current = s;
  return current;
}

// ---------------------------------------------------------------- secret word

export const WORD_GAME_MAX_GUESSES = 6;
/** After this many wrong guesses the example sentence (word masked) is shown. */
export const WORD_GAME_HINT_AFTER = 3;

export type WordMark = 'hit' | 'near' | 'miss';
export type WordGameStatus = 'open' | 'won' | 'lost';

export interface WordGuess {
  letters: string[];
  marks: WordMark[];
}

export interface KidWordGame {
  date: string;
  length: number;
  definition: string;
  /** Example sentence with the word masked; shown after WORD_GAME_HINT_AFTER misses. */
  hint?: string;
  guesses: WordGuess[];
  maxGuesses: number;
  status: WordGameStatus;
  points: number;
  /** Revealed when the game is over. */
  word?: string;
  example?: string;
}

const FINALS: Record<string, string> = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
const TO_FINAL: Record<string, string> = { 'כ': 'ך', 'מ': 'ם', 'נ': 'ן', 'פ': 'ף', 'צ': 'ץ' };

/** Hebrew letters of a word with final forms folded (ם → מ); niqqud, geresh and spaces dropped. */
export function wordLetters(word: string): string[] {
  return [...word.replace(/[֑-ׇ]/g, '')]
    .filter((ch) => /[א-ת]/.test(ch))
    .map((ch) => FINALS[ch] ?? ch);
}

/** Display form of a letter row: the last letter takes its final shape. */
export function withFinalLetter(letters: string[]): string[] {
  if (!letters.length) return letters;
  const out = [...letters];
  const last = out[out.length - 1]!;
  out[out.length - 1] = TO_FINAL[last] ?? last;
  return out;
}

/** Wordle marks: exact letters first, then the remaining letters by count. */
export function scoreWordGuess(secret: string[], guess: string[]): WordMark[] {
  const marks: WordMark[] = guess.map(() => 'miss');
  const left: Record<string, number> = {};
  secret.forEach((ch, i) => {
    if (guess[i] === ch) marks[i] = 'hit';
    else left[ch] = (left[ch] ?? 0) + 1;
  });
  guess.forEach((ch, i) => {
    if (marks[i] === 'hit') return;
    if ((left[ch] ?? 0) > 0) {
      marks[i] = 'near';
      left[ch]! -= 1;
    }
  });
  return marks;
}

// ---------------------------------------------------------------- daily lesson

export const DAILY_LESSON_SIZE = 3;
export const DAILY_LESSON_POINTS = 10;
/** Extra coins per correct answer. */
export const DAILY_LESSON_POINTS_PER_CORRECT = 5;

export interface DailyLessonAnswer {
  activityId: string;
  correct: boolean;
}

export interface KidDailyLesson {
  date: string;
  packId: string;
  packTitle: string;
  packIcon: string;
  activities: PublicLearningActivity[];
  answers: DailyLessonAnswer[];
  status: 'open' | 'done';
  points: number;
}

export interface DailyLessonAnswerResult {
  correct: boolean;
  explanation?: string;
  /** Correct option texts / words, for the feedback card. */
  correctAnswer?: string;
  lesson: KidDailyLesson;
  /** Present when this answer finished the lesson. */
  pointsAwarded?: number;
  sticker?: StickerDrop;
  points?: number;
  level?: number;
  xp?: number;
}

// ---------------------------------------------------------------- first-week quest

export type WelcomeQuestStepId = 'gift' | 'riddle' | 'task' | 'word' | 'lesson' | 'pet' | 'stickers';

export interface WelcomeQuestStepDef {
  id: WelcomeQuestStepId;
  title: string;
  body: string;
  emoji: string;
  coins: number;
}

/** One new step unlocks each day; finishing all of them opens the chest. */
export const WELCOME_QUEST_STEPS: WelcomeQuestStepDef[] = [
  { id: 'gift', title: 'מתנה ראשונה', body: 'פתחו את הכוכב או סובבו את גלגל המזל', emoji: '🎁', coins: 20 },
  { id: 'riddle', title: 'פותרי חידות', body: 'פתרו חידה יומית אחת', emoji: '🧩', coins: 20 },
  { id: 'task', title: 'משימה ראשונה', body: 'סמנו משימה שעשיתם ושלחו להורה', emoji: '✅', coins: 25 },
  { id: 'word', title: 'בלשי מילים', body: 'גלו את המילה הסודית', emoji: '🔤', coins: 25 },
  { id: 'lesson', title: 'מוח חד', body: 'סיימו את השיעור היומי', emoji: '🧠', coins: 25 },
  { id: 'pet', title: 'חבר חדש', body: 'האכילו את פיקו', emoji: '🐣', coins: 25 },
  { id: 'stickers', title: 'אספנים', body: 'אספו 5 מדבקות שונות באלבום', emoji: '📒', coins: 30 },
];

export const WELCOME_QUEST_CHEST_COINS = 150;
/** Kids whose account is older than this when they first open 2.5 don't get the quest. */
export const WELCOME_QUEST_MAX_ACCOUNT_DAYS = 30;

export type WelcomeQuestStepState = 'locked' | 'todo' | 'ready' | 'claimed';

export interface KidWelcomeQuest {
  /** Day of the quest, 1-based (step N unlocks on day N). */
  day: number;
  steps: Array<WelcomeQuestStepDef & { state: WelcomeQuestStepState; unlocksInDays?: number }>;
  chest: 'locked' | 'ready' | 'claimed';
  chestCoins: number;
}

export interface WelcomeQuestClaimResult {
  quest: KidWelcomeQuest | null;
  pointsAwarded: number;
  sticker?: StickerDrop;
  points: number;
  level: number;
  xp: number;
}

/** The kid home pulls all of the above in one call. */
export interface KidPlayHub {
  pet: KidPet;
  quest: KidWelcomeQuest | null;
  album: { owned: number; total: number };
  event?: { id: string; title: string; day: number; days: number };
  /** 2.9: races, swaps, the weekly boss and the parents' riddles. */
  family?: PlayHubFamily;
}

// ---------------------------------------------------------------- parent view & controls

/** What a parent controls per kid for the play layer. */
export interface KidPlaySettings {
  /** The one daily push nudge (only sent if the kid has not played that day). */
  nudge: boolean;
  /** Israel-time hour of the nudge. */
  nudgeHour: number;
  /** Whether Piko's shop is open. */
  petShop: boolean;
  /** Max coins per week (Sun–Sat) in Piko's shop; null = no limit. */
  petShopWeeklyCap: number | null;
  /** Whether Piko's 3D mini games are open. */
  petGames: boolean;
}

export const DEFAULT_KID_PLAY_SETTINGS: KidPlaySettings = { nudge: true, nudgeHour: 16, petShop: true, petShopWeeklyCap: null, petGames: true };
export const NUDGE_HOURS = [15, 16, 17, 18] as const;
export const PET_SHOP_CAPS = [null, 50, 100, 200] as const;

export function resolveKidPlaySettings(raw?: Partial<KidPlaySettings> | null): KidPlaySettings {
  const r = raw ?? {};
  return {
    nudge: r.nudge !== false,
    nudgeHour: (NUDGE_HOURS as readonly number[]).includes(Number(r.nudgeHour)) ? Number(r.nudgeHour) : DEFAULT_KID_PLAY_SETTINGS.nudgeHour,
    petShop: r.petShop !== false,
    petShopWeeklyCap: typeof r.petShopWeeklyCap === 'number' && r.petShopWeeklyCap > 0 ? r.petShopWeeklyCap : null,
    petGames: r.petGames !== false,
  };
}

export type ChallengeKey = 'word' | 'math' | 'language' | 'champion' | 'lesson';

/** A kid's day, for the parent home. */
export interface KidToday {
  kidId: string;
  tasksDone: number;
  tasksTotal: number;
  challenges: Record<ChallengeKey, boolean>;
  riddleStreak: number;
  coinsToday: number;
  stickers: number;
  pet?: { name: string; stage: number; stageName: string; mood: PetMood; level: number };
}

/** This week (since Sunday) per kid, for the parent home. */
export interface FamilyWeekKid {
  kidId: string;
  riddles: number;
  tasks: number;
  coins: number;
}

/** Parent learning view of one kid. */
export interface KidLearningSummary {
  kidId: string;
  assignedTotal: number;
  assignedDone: number;
  /** Every assigned pack is done, so the library at the kid's level is open. */
  libraryOpened: boolean;
  /** Packs the kid finished that a parent did not assign. */
  selfDone: Array<{ id: string; title: string; icon: string }>;
  /** Next packs worth assigning (grade fit, not done, subjects the kid did least). */
  recommended: Array<{ id: string; title: string; icon: string; grade?: number; assignedKidIds: string[] }>;
}
