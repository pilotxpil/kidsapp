/** Piko's world (2.8), the actions: mini-game results, level gifts, characters and places. */
import {
  FURNITURE_BY_ID,
  PET_BOOSTS,
  cleanRoom,
  ownedFurniture,
  PET_CHAR_BY_ID,
  PET_CHARS,
  PET_GAME_IDS,
  PET_GAME_MAX_RATE,
  PET_GAME_MIN_SECONDS,
  PET_GAME_SPARKLES_PER_DAY,
  PET_GAME_SPARKLES_PER_RUN,
  PET_GAME_XP,
  PET_GAME_XP_PER_DAY,
  PET_ITEMS,
  PET_LEVEL_SPARKLES,
  PET_PLACES,
  PET_SURPRISE_EVERY,
  PET_SURPRISE_SPARKLES,
  petLevelFor,
  type KidPet,
  type PetBoostId,
  type PetCharId,
  type PetFamilyBoard,
  type PetGameId,
  type PetGift,
  type PetPlaceId,
  type PetRunResult,
} from '@kidsapp/shared';
import { User, type IUser } from '../models/User';
import { KidPet as KidPetModel } from '../models/KidPlay';
import { dailyPlay, decay, grow, petFor, shopState, toPetPayload, weekStart } from './pet';
import { missionProgress, petChar, petDay } from './petWorld';

type Fail = { ok: false; error: string };

const weekKey = () => weekStart().toISOString().slice(0, 10);

/** This week's best scores of every kid in the family, best first. */
async function familyBoard(familyId: IUser['familyId']): Promise<PetFamilyBoard> {
  const [kids, pets] = await Promise.all([
    User.find({ familyId, role: 'kid' }).select('displayName'),
    KidPetModel.find({ familyId }).select('kidId char weekBest'),
  ]);
  const week = weekKey();
  const rows = (game: PetGameId) =>
    pets
      .flatMap((p) => {
        const kid = kids.find((k) => String(k._id) === String(p.kidId));
        const score = p.weekBest?.week === week ? p.weekBest[game] ?? 0 : 0;
        return kid && score > 0 ? [{ kidId: String(kid._id), name: kid.displayName, char: petChar(p), score }] : [];
      })
      .sort((a, b) => b.score - a.score);
  return { run: rows('run'), jump: rows('jump'), catch: rows('catch'), gates: rows('gates') };
}

export async function getPetWorld(kid: IUser): Promise<{ pet: KidPet; board: PetFamilyBoard }> {
  const pet = await petFor(kid);
  decay(pet);
  const shop = await shopState(kid);
  const payload = toPetPayload(pet, false, shop);
  await pet.save();
  return { pet: payload, board: await familyBoard(kid.familyId) };
}

const num = (v: unknown, max: number) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : 0;
};

/**
 * A finished mini game. The phone reports the score, so it is only trusted within what the play
 * time allows, and what it pays is capped per run and per day.
 */
export async function reportPetRun(
  kid: IUser,
  body: unknown
): Promise<Fail | { ok: true; pet: KidPet; result: PetRunResult; board: PetFamilyBoard; grewTo?: number }> {
  const raw = (body ?? {}) as Record<string, unknown>;
  const game = PET_GAME_IDS.find((g) => g === raw.game);
  if (!game) return { ok: false, error: 'המשחק לא נמצא' };
  const shop = await shopState(kid);
  if (!shop.games) return { ok: false, error: 'ההורים סגרו את המשחקים כרגע' };

  const pet = await petFor(kid);
  decay(pet);
  const day = petDay(pet);
  const seconds = num(raw.seconds, 3600);
  const score = num(raw.score, seconds * PET_GAME_MAX_RATE[game]);
  const counts = seconds >= PET_GAME_MIN_SECONDS;
  const collected = counts ? num(raw.sparkles, PET_GAME_SPARKLES_PER_RUN) : 0;

  const wanted = Array.isArray(raw.boosts) ? (raw.boosts as unknown[]) : [];
  const boostCost = PET_BOOSTS.filter((b) => wanted.includes(b.id as PetBoostId)).reduce((n, b) => n + b.cost, 0);
  pet.sparkles = Math.max(0, (pet.sparkles ?? 0) - boostCost);

  const sparklesEarned = Math.min(collected, Math.max(0, PET_GAME_SPARKLES_PER_DAY - day.sparkles));
  const xpEarned = counts ? Math.min(PET_GAME_XP, Math.max(0, PET_GAME_XP_PER_DAY - day.xp)) : 0;
  day.sparkles += sparklesEarned;
  day.xp += xpEarned;
  if (!day.played.includes(game)) day.played.push(game);
  pet.sparkles += sparklesEarned;

  const before = pet.best?.[game] ?? 0;
  const newRecord = score > before;
  if (newRecord) {
    pet.best = { ...(pet.best ?? {}), [game]: score };
    pet.markModified('best');
  }
  const week = weekKey();
  const weekBest = pet.weekBest?.week === week ? { ...pet.weekBest } : { week };
  if (score > ((weekBest as Partial<Record<PetGameId, number>>)[game] ?? 0)) {
    pet.weekBest = { ...weekBest, [game]: score };
    pet.markModified('weekBest');
  }

  // The day's first play is worth a bit of joy and XP on top, like the old play button.
  const grewA = counts ? dailyPlay(pet) : undefined;
  const grewB = grow(pet, xpEarned);
  const missions = missionProgress(pet, true, {
    [game]: score,
    ...(counts ? { plays: 1, collect: collected } : {}),
    all_games: day.played.length,
  });
  pet.markModified('day');
  await pet.save();

  const grewTo = grewB ?? grewA;
  return {
    ok: true,
    pet: toPetPayload(pet, true, shop),
    board: await familyBoard(kid.familyId),
    result: {
      score,
      best: Math.max(before, score),
      newRecord,
      sparklesEarned,
      xpEarned,
      missionsDone: missions.done,
      allMissionsDone: missions.all,
    },
    ...(grewTo != null ? { grewTo } : {}),
  };
}

/** Open the gift of every level reached since the last time. */
export async function openPetGifts(kid: IUser): Promise<Fail | { ok: true; pet: KidPet; gifts: PetGift[] }> {
  const pet = await petFor(kid);
  decay(pet);
  const { level } = petLevelFor(pet.xp);
  const from = pet.claimedLevel ?? 1;
  if (level <= from) return { ok: false, error: 'אין מתנות כרגע. עולים רמה ומקבלים!' };
  const shop = await shopState(kid);
  const owned = new Set(pet.ownedItems ?? []);
  const gifts: PetGift[] = [];
  for (let l = from + 1; l <= level; l++) {
    const gift: PetGift = { level: l, sparkles: PET_LEVEL_SPARKLES };
    if (l % PET_SURPRISE_EVERY === 0) {
      const pool = PET_ITEMS.filter((i) => !owned.has(i.id) && (!i.premium || shop.premium) && !i.event);
      const item = pool[Math.floor(Math.random() * pool.length)];
      if (item) {
        gift.itemId = item.id;
        owned.add(item.id);
      } else {
        gift.sparkles += PET_SURPRISE_SPARKLES;
      }
    }
    gifts.push(gift);
  }
  pet.claimedLevel = level;
  pet.sparkles = (pet.sparkles ?? 0) + gifts.reduce((n, g) => n + g.sparkles, 0);
  pet.ownedItems = [...owned];
  await pet.save();
  return { ok: true, pet: toPetPayload(pet, true, shop), gifts };
}

/** Switch to a character or place the kid has, or (`buy`) pay sparkles for a new one. */
export async function setPetLook(kid: IUser, kind: unknown, id: unknown, buy: boolean): Promise<Fail | { ok: true; pet: KidPet }> {
  const key = typeof id === 'string' ? id : '';
  const isChar = kind === 'char';
  const def = isChar ? PET_CHARS.find((c) => c.id === key) : kind === 'place' ? PET_PLACES.find((p) => p.id === key) : undefined;
  if (!def) return { ok: false, error: 'לא נמצא' };

  const pet = await petFor(kid);
  decay(pet);
  const owned: string[] = isChar ? pet.chars ?? ['star'] : pet.places ?? ['home'];
  if (def.cost > 0 && !owned.includes(key)) {
    if (!buy) return { ok: false, error: 'קודם פותחים, ואז בוחרים' };
    if (petLevelFor(pet.xp).level < def.level) return { ok: false, error: `נפתח ברמה ${def.level}` };
    if ((pet.sparkles ?? 0) < def.cost) return { ok: false, error: `צריך ${def.cost} נצנצים. אוספים אותם במשחקים!` };
    pet.sparkles -= def.cost;
    if (isChar) pet.chars = [...(pet.chars ?? ['star']), key as PetCharId];
    else pet.places = [...(pet.places ?? ['home']), key as PetPlaceId];
  }
  if (isChar) {
    const next = key as PetCharId;
    pet.charNames = { ...(pet.charNames ?? {}), [petChar(pet)]: pet.name };
    pet.markModified('charNames');
    pet.char = next;
    pet.name = pet.charNames[next] ?? PET_CHAR_BY_ID[next].defaultName;
  } else {
    pet.place = key as PetPlaceId;
  }
  await pet.save();
  return { ok: true, pet: toPetPayload(pet, buy, await shopState(kid)) };
}

/** Save the kid's own arrangement of the room. Anything that doesn't fit is dropped. */
export async function savePetRoom(kid: IUser, body: unknown): Promise<{ ok: true; pet: KidPet }> {
  const pet = await petFor(kid);
  decay(pet);
  pet.room = cleanRoom(body && typeof body === 'object' ? body : {}, ownedFurniture(pet.furniture));
  pet.markModified('room');
  await pet.save();
  return { ok: true, pet: toPetPayload(pet, false, await shopState(kid)) };
}

export async function buyFurniture(kid: IUser, id: string): Promise<Fail | { ok: true; pet: KidPet }> {
  const def = FURNITURE_BY_ID[id];
  if (!def) return { ok: false, error: 'הרהיט לא נמצא' };
  const pet = await petFor(kid);
  decay(pet);
  if (ownedFurniture(pet.furniture).includes(id)) return { ok: false, error: 'כבר יש לכם את זה' };
  if (petLevelFor(pet.xp).level < def.level) return { ok: false, error: `נפתח ברמה ${def.level}` };
  if ((pet.sparkles ?? 0) < def.cost) return { ok: false, error: `צריך ${def.cost} נצנצים. אוספים אותם במשחקים!` };
  pet.sparkles -= def.cost;
  pet.furniture = [...(pet.furniture ?? []), id];
  await pet.save();
  return { ok: true, pet: toPetPayload(pet, true, await shopState(kid)) };
}
