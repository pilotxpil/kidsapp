/**
 * The weekly boss: the whole family beats it with riddles, words, lessons and approved tasks.
 * Damage is always counted from those records, so nothing can drift; a week only stores the boss,
 * its strength (set when the week is first touched) and who opened the treasure.
 */
import {
  BOSSES,
  BOSS_DAMAGE,
  BOSS_HP_PER_KID,
  BOSS_SPARKLES,
  BOSS_STREAK_BONUS,
  BOSS_STREAK_MAX,
  BOSS_TASKS_PER_DAY,
  BOSS_BY_ID,
  type BossDeed,
  type FamilyBoss,
  type StickerDrop,
} from '@kidsapp/shared';
import type { IUser } from '../models/User';
import { User } from '../models/User';
import { BossWeek, type IBossWeek } from '../models/FamilyPlay';
import { KidPet, DailyLesson } from '../models/KidPlay';
import { DailyRiddleClaim } from '../models/DailyRiddleClaim';
import { DailyWordClaim } from '../models/DailyWordClaim';
import { TaskCompletion } from '../models/TaskCompletion';
import { PointTransaction } from '../models/PointTransaction';
import { todayString } from '../utils/format';
import { addDays, weekStartOf } from './riddleBoard';
import { familyKids } from './siblings';
import { dropSticker } from './stickers';
import { petFor } from './pet';
import { pushToUsers } from './push';

type Deeds = Partial<Record<BossDeed, number>>;
type FamilyId = IUser['familyId'];

async function deedsOf(familyId: FamilyId, week: string): Promise<Map<string, Deeds>> {
  const date = { $gte: week, $lte: addDays(week, 6) };
  const reviewedAt = { $gte: new Date(`${week}T00:00:00Z`), $lt: new Date(`${addDays(week, 7)}T00:00:00Z`) };
  const [riddles, words, lessons, tasks] = await Promise.all([
    DailyRiddleClaim.find({ familyId, date, status: 'won' }).select('kidId slot'),
    DailyWordClaim.find({ familyId, date, status: 'approved' }).select('kidId'),
    DailyLesson.find({ familyId, date, status: 'done' }).select('kidId'),
    TaskCompletion.find({ familyId, status: 'approved', reviewedAt }).select('kidId reviewedAt'),
  ]);
  const out = new Map<string, Deeds>();
  const add = (kidId: unknown, deed: BossDeed) => {
    const id = String(kidId);
    const d = out.get(id) ?? {};
    d[deed] = (d[deed] ?? 0) + 1;
    out.set(id, d);
  };
  riddles.forEach((r) => add(r.kidId, r.slot === 'champion' ? 'champion' : 'riddle'));
  words.forEach((w) => add(w.kidId, 'word'));
  lessons.forEach((l) => add(l.kidId, 'lesson'));
  const perDay = new Map<string, number>();
  for (const t of tasks) {
    const key = `${t.kidId}:${t.reviewedAt?.toISOString().slice(0, 10)}`;
    const n = (perDay.get(key) ?? 0) + 1;
    perDay.set(key, n);
    if (n <= BOSS_TASKS_PER_DAY) add(t.kidId, 'task');
  }
  return out;
}

const damageOf = (d: Deeds | undefined) => (Object.keys(BOSS_DAMAGE) as BossDeed[]).reduce((n, k) => n + (d?.[k] ?? 0) * BOSS_DAMAGE[k], 0);
const total = (deeds: Map<string, Deeds>) => [...deeds.values()].reduce((n, d) => n + damageOf(d), 0);

/** This week's boss, created on first touch. Its strength follows the kids who are really active. */
async function weekFor(familyId: FamilyId, week: string): Promise<IBossWeek> {
  const existing = await BossWeek.findOne({ familyId, week });
  if (existing) return existing;
  const [active, prev] = await Promise.all([
    PointTransaction.distinct('kidId', { familyId, createdAt: { $gte: new Date(Date.now() - 14 * 86400_000) } }),
    BossWeek.findOne({ familyId, week: addDays(week, -7) }),
  ]);
  const beat = prev ? !!prev.beatenAt || total(await deedsOf(familyId, prev.week)) >= prev.hp : false;
  const streak = prev && beat ? prev.streak + 1 : 0;
  const hp = Math.round((BOSS_HP_PER_KID * Math.max(1, active.length) * (1 + BOSS_STREAK_BONUS * Math.min(BOSS_STREAK_MAX, streak))) / 10) * 10;
  const index = Math.floor(Date.parse(`${week}T00:00:00Z`) / (7 * 86400_000)) % BOSSES.length;
  try {
    return await BossWeek.create({ familyId, week, boss: BOSSES[index]!.id, hp, streak });
  } catch {
    // made by a parallel request
    return (await BossWeek.findOne({ familyId, week }))!;
  }
}

/** The first time the boss is seen beaten: remember it and tell the kids. */
async function noteBeaten(doc: IBossWeek, exceptKid?: string): Promise<void> {
  const first = await BossWeek.findOneAndUpdate({ _id: doc._id, beatenAt: { $exists: false } }, { $set: { beatenAt: new Date() } });
  if (!first) return;
  const kids = await User.find({ familyId: doc.familyId, role: 'kid' }).select('_id');
  const ids = kids.map((k) => String(k._id)).filter((id) => id !== exceptKid);
  if (ids.length) {
    pushToUsers(ids, { title: `${BOSS_BY_ID[doc.boss]?.name ?? 'הבוס'} הובס! 🎉`, body: 'המשפחה ניצחה. האוצר מחכה לכם באפליקציה!', data: { type: 'boss_beaten' } });
  }
}

export async function getFamilyBoss(kid: IUser): Promise<FamilyBoss> {
  const today = todayString();
  const week = weekStartOf(today);
  const me = String(kid._id);
  const doc = await weekFor(kid.familyId, week);
  const [deeds, { cards }, prev] = await Promise.all([
    deedsOf(kid.familyId, week),
    familyKids(kid.familyId),
    BossWeek.findOne({ familyId: kid.familyId, week: addDays(week, -7), beatenAt: { $exists: true } }),
  ]);
  const damage = total(deeds);
  const beaten = damage >= doc.hp || !!doc.beatenAt;
  if (beaten && !doc.beatenAt) await noteBeaten(doc, me);
  const claimed = doc.claimed.some((id) => String(id) === me);
  let treasure: FamilyBoss['treasure'] = null;
  if (prev && !prev.claimed.some((id) => String(id) === me) && damageOf((await deedsOf(kid.familyId, prev.week)).get(me)) > 0) {
    treasure = { week: prev.week, boss: prev.boss };
  } else if (beaten && !claimed && damageOf(deeds.get(me)) > 0) {
    treasure = { week, boss: doc.boss };
  }
  return {
    week,
    boss: doc.boss,
    hp: doc.hp,
    damage: Math.min(doc.hp, beaten ? doc.hp : damage),
    beaten,
    streak: doc.streak,
    daysLeft: 7 - new Date(`${today}T00:00:00Z`).getUTCDay(),
    kids: [...cards.values()].map((c) => ({ ...c, damage: damageOf(deeds.get(c.kidId)), deeds: deeds.get(c.kidId) ?? {} })).sort((a, b) => b.damage - a.damage),
    treasure,
    claimed,
  };
}

/** Open the treasure: a rare or epic sticker, and sparkles. Never coins. */
export async function openBossTreasure(
  kid: IUser
): Promise<{ ok: false; error: string } | { ok: true; boss: FamilyBoss; sticker: StickerDrop; sparkles: number }> {
  const state = await getFamilyBoss(kid);
  if (!state.treasure) return { ok: false, error: state.beaten && !state.claimed ? 'עזרו במשהו אחד השבוע, והאוצר שלכם' : 'אין אוצר לפתוח כרגע' };
  const marked = await BossWeek.findOneAndUpdate(
    { familyId: kid.familyId, week: state.treasure.week, claimed: { $ne: kid._id } },
    { $addToSet: { claimed: kid._id } }
  );
  if (!marked) return { ok: false, error: 'כבר פתחתם את האוצר הזה' };
  const sticker = await dropSticker(kid, 'champion');
  const pet = await petFor(kid);
  await KidPet.updateOne({ _id: pet._id }, { $inc: { sparkles: BOSS_SPARKLES } });
  return { ok: true, boss: await getFamilyBoss(kid), sticker, sparkles: BOSS_SPARKLES };
}

/** After a win or an approved task: was that the last blow? Runs on its own, never blocks. */
export function checkBoss(familyId: FamilyId | string): void {
  void (async () => {
    const fid = familyId as FamilyId;
    const doc = await weekFor(fid, weekStartOf(todayString()));
    if (!doc.beatenAt && total(await deedsOf(fid, doc.week)) >= doc.hp) await noteBeaten(doc);
  })().catch((err) => console.error('[boss] check failed', err));
}
