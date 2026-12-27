/**
 * Sticker album: every daily success drops a random sticker. Duplicates pay a few coins, and the
 * first time a set is complete its bonus is paid. Seasonal sets only drop while their event runs.
 * The regular sets are grouped into albums that open one after the other, and the fifth copy of a
 * sticker turns it gold, so duplicates still lead somewhere once an album is full.
 */
import { clientKnowsHolidays } from '../utils/clientContext';
import {
  STICKER_BY_ID,
  STICKER_DUPLICATE_COINS,
  STICKER_GOLD_COUNT,
  STICKER_GOLD_SPARKLES,
  STICKER_SETS,
  STICKER_VOLUMES,
  STICKER_VOLUME_UNLOCK,
  activeRiddleEvent,
  openStickerVolume,
  type KidStickerAlbum,
  type StickerDef,
  type StickerDrop,
  type StickerRarity,
  type StickerSetDef,
  type StickerSource,
} from '@kidsapp/shared';
import type { IUser } from '../models/User';
import { KidAlbum, KidPet, type IKidAlbum } from '../models/KidPlay';
import { todayString } from '../utils/format';
import { awardPoints } from './gamification';
import { petFor } from './pet';

const ODDS: Record<StickerSource, Record<StickerRarity, number>> = {
  riddle: { common: 0.72, rare: 0.24, epic: 0.04 },
  word: { common: 0.72, rare: 0.24, epic: 0.04 },
  lesson: { common: 0.72, rare: 0.24, epic: 0.04 },
  champion: { common: 0, rare: 0.7, epic: 0.3 },
  quest: { common: 0, rare: 0, epic: 1 },
};

/** Share of drops that come from the seasonal set while its event runs. */
const EVENT_SHARE = 0.5;

function rollRarity(source: StickerSource): StickerRarity {
  const odds = ODDS[source];
  const r = Math.random();
  if (r < odds.epic) return 'epic';
  if (r < odds.epic + odds.rare) return 'rare';
  return 'common';
}

function pick<T>(list: T[]): T {
  return list[Math.floor(Math.random() * list.length)]!;
}

async function albumFor(kid: IUser): Promise<IKidAlbum> {
  const existing = await KidAlbum.findOne({ kidId: kid._id });
  if (existing) return existing;
  try {
    return await KidAlbum.create({ kidId: kid._id, familyId: kid.familyId });
  } catch {
    // Created by a parallel request.
    return (await KidAlbum.findOne({ kidId: kid._id }))!;
  }
}

/** Draw a sticker: prefer ones the kid is missing (two tries), within the rolled rarity. */
function draw(source: StickerSource, date: string, owned: Map<string, number>): { sticker: StickerDef; set: StickerSetDef } {
  const event = activeRiddleEvent(date);
  const seasonal = event ? STICKER_SETS.filter((s) => s.event === event.id) : [];
  const open = openStickerVolume((id) => (owned.get(id) ?? 0) > 0);
  const regular = STICKER_SETS.filter((s) => !s.event && s.volume <= open);
  const sets = seasonal.length && Math.random() < EVENT_SHARE ? seasonal : regular;
  const rarity = rollRarity(source);
  const candidates = sets.flatMap((set) => set.stickers.filter((st) => st.rarity === rarity).map((sticker) => ({ sticker, set })));
  let choice = pick(candidates);
  if (owned.get(choice.sticker.id)) {
    const missing = candidates.filter((c) => !owned.get(c.sticker.id));
    if (missing.length && Math.random() < 0.6) choice = pick(missing);
  }
  return choice;
}

/** Give the kid a sticker for a success. Pays duplicate coins and set bonuses through awardPoints. */
export async function dropSticker(kid: IUser, source: StickerSource): Promise<StickerDrop> {
  const album = await albumFor(kid);
  const { sticker } = draw(source, todayString(), album.stickers);
  const before = (await KidAlbum.findOneAndUpdate({ _id: album._id }, { $inc: { [`stickers.${sticker.id}`]: 1 } }, { new: false })) ?? album;
  const drop = await settleSticker(kid, sticker.id, before);
  if (!drop.isNew) {
    drop.duplicateCoins = STICKER_DUPLICATE_COINS;
    await awardPoints(kid, STICKER_DUPLICATE_COINS, 'bonus', 'מדבקה כפולה');
  }
  return drop;
}

/**
 * What a sticker the kid just got brings with it (gold, a new album, a finished set), whether it
 * was a drop or a swap. `album` is the album as it was right before.
 */
export async function settleSticker(kid: IUser, stickerId: string, album: IKidAlbum): Promise<StickerDrop> {
  const sticker = STICKER_BY_ID[stickerId]!;
  const set = STICKER_SETS.find((s) => s.id === sticker.setId)!;
  const count = (album.stickers.get(stickerId) ?? 0) + 1;
  const had = (id: string) => (album.stickers.get(id) ?? 0) > 0;
  const has = (id: string) => id === stickerId || had(id);
  const drop: StickerDrop = {
    stickerId: sticker.id,
    setId: set.id,
    emoji: sticker.emoji,
    name: sticker.name,
    rarity: sticker.rarity,
    isNew: count === 1,
    count,
  };

  if (count === STICKER_GOLD_COUNT) {
    const pet = await petFor(kid);
    await KidPet.updateOne({ _id: pet._id }, { $inc: { sparkles: STICKER_GOLD_SPARKLES } });
    drop.goldSparkles = STICKER_GOLD_SPARKLES;
  }

  if (count > 1) return drop;

  const open = openStickerVolume(has);
  if (open > openStickerVolume(had)) drop.openedVolume = open;

  const complete = set.stickers.every((st) => has(st.id));
  if (complete) {
    // Only the request that adds the set to completedSets pays the bonus.
    const marked = await KidAlbum.findOneAndUpdate(
      { _id: album._id, completedSets: { $ne: set.id } },
      { $addToSet: { completedSets: set.id } }
    );
    if (marked) {
      await awardPoints(kid, set.bonus, 'bonus', `אלבום הושלם: ${set.title}`);
      drop.setCompleted = { setId: set.id, title: set.title, bonus: set.bonus };
    }
  }
  return drop;
}

export async function getStickerAlbum(kid: IUser): Promise<KidStickerAlbum> {
  const album = await KidAlbum.findOne({ kidId: kid._id });
  const owned = album?.stickers ?? new Map<string, number>();
  const event = activeRiddleEvent(todayString());
  const open = openStickerVolume((id) => (owned.get(id) ?? 0) > 0);
  const sets = STICKER_SETS
    .filter((s) => s.event || s.volume <= open)
    // A seasonal set shows while its event runs, and afterwards only to kids who own part of it.
    .filter((s) => !s.event || s.event === event?.id || s.stickers.some((st) => owned.get(st.id)))
    .map((s) => {
      const stickers = s.stickers.map((st) => ({ ...st, count: owned.get(st.id) ?? 0 }));
      const have = stickers.filter((st) => st.count > 0).length;
      return {
        id: s.id,
        title: s.title,
        emoji: s.emoji,
        color: s.color,
        bonus: s.bonus,
        // older apps call any seasonal set a Hanukkah one, so they get the others without the tag
        ...(s.event ? (s.event === 'hanukkah' || clientKnowsHolidays() ? { event: s.event } : {}) : { volume: s.volume }),
        owned: have,
        total: stickers.length,
        complete: have === stickers.length,
        stickers,
      };
    });
  const inOpen = sets.reduce((n, s) => n + ('volume' in s && s.volume === open ? s.owned : 0), 0);
  return {
    sets,
    owned: sets.reduce((n, s) => n + s.owned, 0),
    total: sets.reduce((n, s) => n + s.total, 0),
    gold: sets.reduce((n, s) => n + s.stickers.filter((st) => st.count >= STICKER_GOLD_COUNT).length, 0),
    ...(open < STICKER_VOLUMES.length ? { next: { volume: open + 1, left: Math.max(1, STICKER_VOLUME_UNLOCK - inOpen) } } : {}),
  };
}

/** Distinct stickers the kid owns (for the quest). */
export async function distinctStickerCount(kidId: IUser['_id']): Promise<number> {
  const album = await KidAlbum.findOne({ kidId });
  if (!album) return 0;
  return [...album.stickers.values()].filter((n) => n > 0).length;
}
