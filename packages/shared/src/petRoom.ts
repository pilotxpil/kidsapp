/** The pet's own room (2.9): furniture bought with sparkles and placed by the kid, spot by spot. */

export type RoomSpotKind = 'floor' | 'wall';

export interface FurnitureDef {
  id: string;
  name: string;
  emoji: string;
  kind: RoomSpotKind;
  cost: number;
  level: number;
}

export const FURNITURE: FurnitureDef[] = [
  { id: 'plant', name: 'עציץ', emoji: '🪴', kind: 'floor', cost: 0, level: 1 },
  { id: 'bed', name: 'מיטה', emoji: '🛏️', kind: 'floor', cost: 0, level: 1 },
  { id: 'lamp', name: 'מנורה', emoji: '💡', kind: 'floor', cost: 40, level: 1 },
  { id: 'beanbag', name: 'פוף', emoji: '🫘', kind: 'floor', cost: 60, level: 1 },
  { id: 'toybox', name: 'ארגז צעצועים', emoji: '🧸', kind: 'floor', cost: 70, level: 2 },
  { id: 'table', name: 'שולחן ועוגה', emoji: '🎂', kind: 'floor', cost: 80, level: 3 },
  { id: 'bookshelf', name: 'ספרייה', emoji: '📚', kind: 'floor', cost: 100, level: 4 },
  { id: 'drums', name: 'תופים', emoji: '🥁', kind: 'floor', cost: 140, level: 6 },
  { id: 'aquarium', name: 'אקווריום', emoji: '🐠', kind: 'floor', cost: 180, level: 8 },
  { id: 'arcade', name: 'מכונת משחקים', emoji: '🕹️', kind: 'floor', cost: 240, level: 10 },
  { id: 'rocket', name: 'טיל', emoji: '🚀', kind: 'floor', cost: 320, level: 14 },
  { id: 'trophy', name: 'גביע ענק', emoji: '🏆', kind: 'floor', cost: 450, level: 20 },
  { id: 'window', name: 'חלון', emoji: '🪟', kind: 'wall', cost: 0, level: 1 },
  { id: 'poster-star', name: 'פוסטר כוכב', emoji: '⭐', kind: 'wall', cost: 30, level: 1 },
  { id: 'poster-heart', name: 'פוסטר לב', emoji: '💜', kind: 'wall', cost: 30, level: 1 },
  { id: 'clock', name: 'שעון', emoji: '🕒', kind: 'wall', cost: 50, level: 2 },
  { id: 'flags', name: 'שרשרת דגלים', emoji: '🎏', kind: 'wall', cost: 70, level: 4 },
  { id: 'neon', name: 'ברק ניאון', emoji: '⚡', kind: 'wall', cost: 160, level: 9 },
];
export const FURNITURE_BY_ID: Record<string, FurnitureDef> = Object.fromEntries(FURNITURE.map((f) => [f.id, f]));

/**
 * Where things can stand. Floor spots go from the back row to the front; the middle is kept free
 * for the pet. x and z are in island units (the room is about 3.8 wide).
 */
export interface RoomSpot {
  id: string;
  kind: RoomSpotKind;
  x: number;
  /** Depth on the floor, or height on the wall. */
  d: number;
}
export const ROOM_SPOTS: RoomSpot[] = [
  { id: 'w1', kind: 'wall', x: -1.45, d: 1.6 },
  { id: 'w2', kind: 'wall', x: -0.62, d: 1.95 },
  { id: 'w3', kind: 'wall', x: 0.62, d: 1.95 },
  { id: 'w4', kind: 'wall', x: 1.45, d: 1.6 },
  { id: 'b1', kind: 'floor', x: -1.48, d: -0.9 },
  { id: 'b2', kind: 'floor', x: -0.62, d: -1.0 },
  { id: 'b3', kind: 'floor', x: 0.62, d: -1.0 },
  { id: 'b4', kind: 'floor', x: 1.48, d: -0.9 },
  { id: 'm1', kind: 'floor', x: -1.45, d: -0.05 },
  { id: 'm2', kind: 'floor', x: 1.45, d: -0.05 },
  { id: 'f1', kind: 'floor', x: -1.4, d: 0.8 },
  { id: 'f2', kind: 'floor', x: 1.4, d: 0.8 },
];
export const ROOM_SPOT_BY_ID: Record<string, RoomSpot> = Object.fromEntries(ROOM_SPOTS.map((s) => [s.id, s]));

/** Free to switch any time. */
export const ROOM_WALLS = ['#BFE3FF', '#FFD3E6', '#D9CCFF', '#C9F2D6', '#FFE7B0', '#4A3F87'] as const;
export const ROOM_FLOORS = ['#E3B37A', '#B98350', '#F5EFE4', '#9ADBC6', '#C9A8F0', '#6C7A99'] as const;

export interface PetRoom {
  wall: string;
  floor: string;
  /** Spot id -> furniture id. One piece can stand in one spot only. */
  items: Record<string, string>;
}

export const DEFAULT_ROOM: PetRoom = { wall: ROOM_WALLS[0], floor: ROOM_FLOORS[0], items: { b1: 'bed', m2: 'plant', w2: 'window' } };

/** Free pieces belong to everyone. */
export function ownedFurniture(bought: readonly string[] | undefined): string[] {
  return FURNITURE.filter((f) => f.cost === 0 || bought?.includes(f.id)).map((f) => f.id);
}

/** Keep only what fits: known spots, the right kind, pieces the kid owns, each one once. */
export function cleanRoom(raw: unknown, owned: readonly string[]): PetRoom {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<PetRoom>;
  const items: Record<string, string> = {};
  const used = new Set<string>();
  const wanted = r.items && typeof r.items === 'object' ? (r.items as Record<string, unknown>) : raw ? {} : DEFAULT_ROOM.items;
  for (const spot of ROOM_SPOTS) {
    const id = wanted[spot.id];
    const def = typeof id === 'string' ? FURNITURE_BY_ID[id] : undefined;
    if (!def || def.kind !== spot.kind || used.has(def.id) || !owned.includes(def.id)) continue;
    used.add(def.id);
    items[spot.id] = def.id;
  }
  return {
    wall: (ROOM_WALLS as readonly string[]).includes(r.wall ?? '') ? r.wall! : DEFAULT_ROOM.wall,
    floor: (ROOM_FLOORS as readonly string[]).includes(r.floor ?? '') ? r.floor! : DEFAULT_ROOM.floor,
    items,
  };
}
