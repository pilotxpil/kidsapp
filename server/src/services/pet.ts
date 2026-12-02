/**
 * Piko the pet. It grows (pet XP) from the kid's daily successes, feeding and play; fullness and joy
 * drift down slowly while the kid is away, so a returning kid finds a hungry, slightly sad Piko.
 * Decay is applied lazily on every read/write — nothing runs in the background.
 */
import {
  PET_DEFAULT_NAME,
  PET_FEED_COST,
  PET_FEEDS_PER_DAY,
  PET_ITEM_BY_ID,
  resolveKidPlaySettings,
  PET_MAX_NAME,
  PET_STAGES,
  PET_XP,
  petStageFor,
  type KidPet,
  type PetActionResult,
  type PetMood,
  type PetItemSlot,
  type PetXpSource,
} from '@kidsapp/shared';
import type { IUser } from '../models/User';
import { KidPet as KidPetModel, type IKidPet } from '../models/KidPlay';
import { todayString } from '../utils/format';
import { deductPoints } from './gamification';
import { Family } from '../models/Family';
import { PointTransaction } from '../models/PointTransaction';
import { isFamilyPremium } from './entitlements';

const HOUR = 3600_000;
/** Points lost per hour away (about 20 fullness and 15 joy a day). */
const FULLNESS_PER_HOUR = 20 / 24;
const JOY_PER_HOUR = 15 / 24;
const FEED_FULLNESS = 40;
const FEED_JOY = 10;
const PLAY_JOY = 35;
/** A daily success also cheers Piko up a little. */
const SUCCESS_JOY = 8;

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

async function petFor(kid: IUser): Promise<IKidPet> {
  const existing = await KidPetModel.findOne({ kidId: kid._id });
  if (existing) return existing;
  try {
    return await KidPetModel.create({ kidId: kid._id, familyId: kid.familyId, name: PET_DEFAULT_NAME });
  } catch {
    return (await KidPetModel.findOne({ kidId: kid._id }))!;
  }
}

/** Bring fullness/joy up to now. Mutates the doc; the caller saves. */
function decay(pet: IKidPet, now = new Date()): void {
  const hours = Math.max(0, (now.getTime() - pet.decayAt.getTime()) / HOUR);
  if (hours < 0.05) return;
  pet.fullness = clamp(pet.fullness - hours * FULLNESS_PER_HOUR);
  pet.joy = clamp(pet.joy - hours * JOY_PER_HOUR);
  pet.decayAt = now;
}

function moodOf(pet: IKidPet, justActed = false): PetMood {
  if (justActed && pet.fullness >= 40 && pet.joy >= 40) return 'excited';
  if (pet.fullness < 35) return 'hungry';
  if (pet.joy < 35) return 'sad';
  return 'happy';
}

async function familyIsPremium(familyId: IUser['familyId']): Promise<boolean> {
  return isFamilyPremium(await Family.findById(familyId));
}

type ShopState = { premium: boolean; enabled: boolean; budgetLeft: number | null };

/** Sunday 00:00 UTC of this week (the shop budget resets then). */
function weekStart(now = new Date()): Date {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  return d;
}

async function shopState(kid: IUser): Promise<ShopState> {
  const settings = resolveKidPlaySettings(kid.playSettings);
  const premium = await familyIsPremium(kid.familyId);
  if (settings.petShopWeeklyCap == null) return { premium, enabled: settings.petShop, budgetLeft: null };
  const spent = await PointTransaction.aggregate<{ n: number }>([
    { $match: { kidId: kid._id, type: 'redemption', description: { $regex: '^החנות של ' }, createdAt: { $gte: weekStart() } } },
    { $group: { _id: null, n: { $sum: '$amount' } } },
  ]);
  const used = -(spent[0]?.n ?? 0);
  return { premium, enabled: settings.petShop, budgetLeft: Math.max(0, settings.petShopWeeklyCap - used) };
}

export function toPetPayload(pet: IKidPet, justActed = false, shop: ShopState = { premium: false, enabled: true, budgetLeft: null }): KidPet {
  const premium = shop.premium;
  const today = todayString();
  const stage = petStageFor(pet.xp);
  const next = PET_STAGES.find((s) => s.stage === stage.stage + 1);
  const feedsUsed = pet.feedDate === today ? pet.feedsToday : 0;
  const equipped = pet.equipped ?? {};
  return {
    name: pet.name,
    owned: pet.ownedItems ?? [],
    equipped: {
      ...(equipped.hat ? { hat: equipped.hat } : {}),
      ...(equipped.color ? { color: equipped.color } : {}),
      ...(equipped.acc ? { acc: equipped.acc } : {}),
    },
    premium,
    shopEnabled: shop.enabled,
    shopBudgetLeft: shop.budgetLeft,
    stage: stage.stage,
    stageName: stage.name,
    xp: pet.xp,
    stageXp: stage.xp,
    nextStageXp: next ? next.xp : null,
    fullness: pet.fullness,
    joy: pet.joy,
    mood: moodOf(pet, justActed),
    feedCost: PET_FEED_COST,
    feedsLeftToday: Math.max(0, PET_FEEDS_PER_DAY - feedsUsed),
    canPlayToday: pet.playDate !== today,
  };
}

function grow(pet: IKidPet, amount: number): number | undefined {
  const before = petStageFor(pet.xp).stage;
  pet.xp += amount;
  const after = petStageFor(pet.xp).stage;
  return after > before ? after : undefined;
}

export async function getPet(kid: IUser): Promise<KidPet> {
  const pet = await petFor(kid);
  decay(pet);
  await pet.save();
  return toPetPayload(pet, false, await shopState(kid));
}

export async function feedPet(kid: IUser): Promise<{ ok: true; result: PetActionResult } | { ok: false; error: string }> {
  const pet = await petFor(kid);
  decay(pet);
  const today = todayString();
  if (pet.feedDate !== today) {
    pet.feedDate = today;
    pet.feedsToday = 0;
  }
  if (pet.feedsToday >= PET_FEEDS_PER_DAY) return { ok: false, error: `${pet.name} כבר שבע להיום. נתראה מחר!` };
  if (pet.fullness >= 95) return { ok: false, error: `${pet.name} מלא לגמרי עכשיו` };
  if (kid.points < PET_FEED_COST) return { ok: false, error: `צריך ${PET_FEED_COST} מטבעות כדי להאכיל` };

  await deductPoints(kid, PET_FEED_COST, `האכלת ${pet.name}`);
  pet.feedsToday += 1;
  pet.fedEver = true;
  pet.fullness = clamp(pet.fullness + FEED_FULLNESS);
  pet.joy = clamp(pet.joy + FEED_JOY);
  const grewTo = grow(pet, PET_XP.feed);
  await pet.save();
  return {
    ok: true,
    result: {
      pet: toPetPayload(pet, true, await shopState(kid)),
      ...(grewTo != null ? { grewTo } : {}),
      points: kid.points,
      level: kid.level,
      xp: kid.xp,
    },
  };
}

export async function playWithPet(kid: IUser): Promise<{ ok: true; result: PetActionResult } | { ok: false; error: string }> {
  const pet = await petFor(kid);
  decay(pet);
  const today = todayString();
  if (pet.playDate === today) return { ok: false, error: `כבר שיחקתם היום עם ${pet.name}. נשחק שוב מחר!` };
  pet.playDate = today;
  pet.joy = clamp(pet.joy + PLAY_JOY);
  const grewTo = grow(pet, PET_XP.play);
  await pet.save();
  return { ok: true, result: { pet: toPetPayload(pet, true, await shopState(kid)), ...(grewTo != null ? { grewTo } : {}) } };
}

export async function renamePet(kid: IUser, raw: unknown): Promise<{ ok: true; pet: KidPet } | { ok: false; error: string }> {
  const name = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
  if (!name) return { ok: false, error: 'תנו לחבר שלכם שם' };
  if (name.length > PET_MAX_NAME) return { ok: false, error: `עד ${PET_MAX_NAME} תווים` };
  const pet = await petFor(kid);
  decay(pet);
  pet.name = name;
  await pet.save();
  return { ok: true, pet: toPetPayload(pet, false, await shopState(kid)) };
}

/** A daily success feeds the pet's growth. Returns the new stage when it grew. */
export async function petCheer(kid: IUser, source: PetXpSource): Promise<number | undefined> {
  const pet = await petFor(kid);
  decay(pet);
  pet.joy = clamp(pet.joy + SUCCESS_JOY);
  const grewTo = grow(pet, PET_XP[source]);
  await pet.save();
  return grewTo;
}

export async function petWasFed(kidId: IUser['_id']): Promise<boolean> {
  return !!(await KidPetModel.exists({ kidId, fedEver: true }));
}

type ShopOutcome =
  | { ok: true; result: PetActionResult }
  | { ok: false; error: string; premiumRequired?: boolean };

/** Buy a shop item for Piko (coins); it is put on right away. */
export async function buyPetItem(kid: IUser, itemId: string): Promise<ShopOutcome> {
  const item = PET_ITEM_BY_ID[itemId];
  if (!item) return { ok: false, error: 'הפריט לא נמצא' };
  const shop = await shopState(kid);
  if (!shop.enabled) return { ok: false, error: 'ההורים סגרו את החנות של פיקו' };
  if (item.premium && !shop.premium) return { ok: false, error: 'הפריט הזה זמין במנוי פרימיום', premiumRequired: true };
  if (shop.budgetLeft != null && item.cost > shop.budgetLeft) {
    return { ok: false, error: `נשארו ${shop.budgetLeft} מטבעות בתקציב השבועי של החנות` };
  }
  const pet = await petFor(kid);
  decay(pet);
  if ((pet.ownedItems ?? []).includes(item.id)) return { ok: false, error: 'כבר יש לכם את הפריט הזה' };
  if (kid.points < item.cost) return { ok: false, error: `צריך ${item.cost} מטבעות` };
  await deductPoints(kid, item.cost, `החנות של ${pet.name}: ${item.name}`);
  pet.ownedItems = [...(pet.ownedItems ?? []), item.id];
  pet.equipped = { ...(pet.equipped ?? {}), [item.slot]: item.id };
  pet.joy = clamp(pet.joy + 15);
  pet.markModified('equipped');
  await pet.save();
  return { ok: true, result: { pet: toPetPayload(pet, true, await shopState(kid)), points: kid.points, level: kid.level, xp: kid.xp } };
}

/** Put on an owned item, or take a slot off (itemId null). */
export async function equipPetItem(kid: IUser, slot: unknown, itemId: unknown): Promise<ShopOutcome> {
  if (slot !== 'hat' && slot !== 'color' && slot !== 'acc') return { ok: false, error: 'סוג פריט לא תקין' };
  const pet = await petFor(kid);
  decay(pet);
  const equipped = { ...(pet.equipped ?? {}) };
  if (itemId == null || itemId === '') {
    delete equipped[slot as PetItemSlot];
  } else {
    const item = typeof itemId === 'string' ? PET_ITEM_BY_ID[itemId] : undefined;
    if (!item || item.slot !== slot) return { ok: false, error: 'הפריט לא נמצא' };
    if (!(pet.ownedItems ?? []).includes(item.id)) return { ok: false, error: 'קודם קונים את הפריט' };
    equipped[slot as PetItemSlot] = item.id;
  }
  pet.equipped = equipped;
  pet.markModified('equipped');
  await pet.save();
  return { ok: true, result: { pet: toPetPayload(pet, false, await shopState(kid)) } };
}
