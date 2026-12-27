/**
 * Races between siblings: one kid runs a course, the other runs the same course against the first
 * one's ghost. The run itself goes through reportPetRun like any other (records, missions, caps).
 */
import {
  DUEL_DAYS,
  DUEL_LOSE_SPARKLES,
  DUEL_NEW_PER_DAY,
  DUEL_PAID_PER_DAY,
  DUEL_WIN_SPARKLES,
  GHOST_MAX_SAMPLES,
  PET_GAME_MIN_SECONDS,
  resolveKidPlaySettings,
  type DuelResult,
  type FamilyKid,
  type KidDuel,
  type KidPet,
  type PetFamilyBoard,
  type PetRunResult,
} from '@kidsapp/shared';
import type { IUser } from '../models/User';
import { User } from '../models/User';
import { KidPet as KidPetModel } from '../models/KidPlay';
import { Duel, type IDuel } from '../models/FamilyPlay';
import { todayString } from '../utils/format';
import { petFor, getPet } from './pet';
import { reportPetRun } from './petGames';
import { familyKids, isId } from './siblings';
import { pushToUsers } from './push';

type Fail = { ok: false; error: string };
type Run = { ok: true; pet: KidPet; board: PetFamilyBoard; result: PetRunResult; grewTo?: number; duel: DuelResult };

const cutoff = () => new Date(Date.now() - DUEL_DAYS * 86400_000);
const isOpen = (d: IDuel) => d.status === 'waiting' && d.createdAt >= cutoff();

function toPayload(d: IDuel, cards: Map<string, FamilyKid>, me: string): KidDuel | null {
  const from = cards.get(String(d.fromId));
  const to = cards.get(String(d.toId));
  if (!from || !to) return null;
  return {
    id: String(d._id),
    from,
    to,
    seed: d.seed,
    status: d.status === 'done' ? 'done' : isOpen(d) ? 'waiting' : 'expired',
    fromScore: d.fromScore,
    ...(d.toScore != null ? { toScore: d.toScore } : {}),
    ...(d.winnerId ? { winnerId: String(d.winnerId) } : {}),
    ...(d.status === 'done' && !d.seen && String(d.fromId) === me ? { unseen: true } : {}),
    createdAt: d.createdAt.toISOString(),
  };
}

export async function paidDuelsLeft(kidId: IUser['_id']): Promise<number> {
  const n = await Duel.countDocuments({ paid: { $elemMatch: { kidId, date: todayString() } } });
  return Math.max(0, DUEL_PAID_PER_DAY - n);
}

export async function listDuels(kid: IUser, cards: Map<string, FamilyKid>): Promise<KidDuel[]> {
  const me = String(kid._id);
  const list = await Duel.find({ familyId: kid.familyId, $or: [{ fromId: kid._id }, { toId: kid._id }] })
    .select('-trace')
    .sort({ createdAt: -1 })
    .limit(12);
  return list
    .filter((d) => d.status === 'done' || isOpen(d))
    .map((d) => toPayload(d, cards, me))
    .filter((d): d is KidDuel => !!d);
}

/** Waiting races and unseen results, for the home card. */
export async function duelCounts(kid: IUser): Promise<{ waiting: number; fromId?: string; results: number }> {
  const [waiting, results] = await Promise.all([
    Duel.find({ familyId: kid.familyId, toId: kid._id, status: 'waiting', createdAt: { $gte: cutoff() } }).select('fromId').sort({ createdAt: -1 }),
    Duel.countDocuments({ familyId: kid.familyId, fromId: kid._id, status: 'done', seen: false }),
  ]);
  return { waiting: waiting.length, ...(waiting[0] ? { fromId: String(waiting[0].fromId) } : {}), results };
}

const gamesOpen = (kid: IUser) => resolveKidPlaySettings(kid.playSettings).petGames;

function cleanTrace(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const out = raw.slice(0, GHOST_MAX_SAMPLES * 3).map((n) => (Number.isFinite(n) ? Math.max(-1000, Math.min(200_000, Math.round(n as number))) : 0));
  return out.slice(0, out.length - (out.length % 3));
}

const tooShort = (run: unknown) => !(Number((run as { seconds?: unknown } | null)?.seconds) >= PET_GAME_MIN_SECONDS);

export async function startDuel(kid: IUser, body: unknown): Promise<Fail | Run> {
  const raw = (body ?? {}) as Record<string, unknown>;
  if (!isId(raw.to) || raw.to === String(kid._id)) return { ok: false, error: 'בחרו מול מי להתחרות' };
  if (!gamesOpen(kid)) return { ok: false, error: 'ההורים סגרו את המשחקים כרגע' };
  const rival = await User.findOne({ _id: raw.to, familyId: kid.familyId, role: 'kid' });
  if (!rival) return { ok: false, error: 'הילד לא נמצא' };
  if (!gamesOpen(rival)) return { ok: false, error: `המשחקים של ${rival.displayName} סגורים כרגע` };
  if (tooShort(raw.run)) return { ok: false, error: 'הריצה הייתה קצרה מדי לקרב. נסו שוב!' };
  const [today, open] = await Promise.all([
    Duel.countDocuments({ fromId: kid._id, createdAt: { $gte: new Date(`${todayString()}T00:00:00Z`) } }),
    Duel.exists({ fromId: kid._id, toId: rival._id, status: 'waiting', createdAt: { $gte: cutoff() } }),
  ]);
  if (open) return { ok: false, error: `הקרב הקודם עם ${rival.displayName} עוד מחכה לתשובה` };
  if (today >= DUEL_NEW_PER_DAY) return { ok: false, error: 'שלחתם מספיק קרבות להיום. מחר יש עוד!' };

  const run = await reportPetRun(kid, { ...(raw.run as object), game: 'run', boosts: [] });
  if (!run.ok) return run;
  const duel = await Duel.create({
    familyId: kid.familyId,
    fromId: kid._id,
    toId: rival._id,
    seed: Math.abs(Math.floor(Number(raw.seed))) % 2 ** 31 || 1,
    fromScore: run.result.score,
    trace: cleanTrace(raw.trace),
  });
  pushToUsers([String(rival._id)], {
    title: `הזמנה לקרב מ${kid.displayName}! ⚔️`,
    body: `${run.result.score} מטר במרוץ. תצליחו לעבור את זה?`,
    data: { type: 'duel_challenge' },
  });
  const { cards } = await familyKids(kid.familyId);
  return { ...run, duel: { duel: toPayload(duel, cards, String(kid._id))!, outcome: 'sent', sparkles: 0 } };
}

export async function duelGhost(kid: IUser, id: unknown): Promise<Fail | { ok: true; duel: KidDuel; trace: number[] }> {
  const d = isId(id) ? await Duel.findOne({ _id: id, familyId: kid.familyId, toId: kid._id }) : null;
  if (!d || !isOpen(d)) return { ok: false, error: 'הקרב הזה כבר נגמר' };
  const { cards } = await familyKids(kid.familyId);
  const duel = toPayload(d, cards, String(kid._id));
  return duel ? { ok: true, duel, trace: [...d.trace] } : { ok: false, error: 'הקרב הזה כבר נגמר' };
}

/** Pay one side of a finished race, within its daily cap. */
async function pay(duelId: IDuel['_id'], kid: IUser, amount: number): Promise<number> {
  if ((await paidDuelsLeft(kid._id)) <= 0) return 0;
  await Duel.updateOne({ _id: duelId }, { $push: { paid: { kidId: kid._id, date: todayString() } } });
  const pet = await petFor(kid);
  await KidPetModel.updateOne({ _id: pet._id }, { $inc: { sparkles: amount } });
  return amount;
}

export async function answerDuel(kid: IUser, id: unknown, body: unknown): Promise<Fail | Run> {
  const d = isId(id) ? await Duel.findOne({ _id: id, familyId: kid.familyId, toId: kid._id }).select('-trace') : null;
  if (!d || !isOpen(d)) return { ok: false, error: 'הקרב הזה כבר נגמר' };
  const rival = await User.findOne({ _id: d.fromId, familyId: kid.familyId, role: 'kid' });
  if (!rival) return { ok: false, error: 'הילד לא נמצא' };
  const run = await reportPetRun(kid, { ...((body as { run?: object } | null)?.run ?? {}), game: 'run', boosts: [] });
  if (!run.ok) return run;

  const score = run.result.score;
  const outcome = score > d.fromScore ? 'win' : score < d.fromScore ? 'lose' : 'draw';
  const winner = outcome === 'win' ? kid : outcome === 'lose' ? rival : null;
  const done = await Duel.findOneAndUpdate(
    { _id: d._id, status: 'waiting' },
    { $set: { status: 'done', toScore: score, ...(winner ? { winnerId: winner._id } : {}) } },
    { new: true }
  ).select('-trace');
  if (!done) return { ok: false, error: 'הקרב הזה כבר נגמר' };

  const [mine, theirs] = [
    await pay(d._id, kid, outcome === 'win' ? DUEL_WIN_SPARKLES : DUEL_LOSE_SPARKLES),
    await pay(d._id, rival, outcome === 'lose' ? DUEL_WIN_SPARKLES : DUEL_LOSE_SPARKLES),
  ];
  pushToUsers([String(rival._id)], {
    title: outcome === 'lose' ? `ניצחת את ${kid.displayName}! 🏆` : outcome === 'win' ? `הפעם הניצחון של ${kid.displayName} ⚔️` : `תיקו עם ${kid.displayName}!`,
    body: `${d.fromScore} מול ${score} מטר.${theirs ? ` קיבלת ${theirs} נצנצים.` : ''}`,
    data: { type: 'duel_result' },
  });
  const { cards } = await familyKids(kid.familyId);
  return { ...run, pet: await getPet(kid), duel: { duel: toPayload(done, cards, String(kid._id))!, outcome, sparkles: mine } };
}

export async function markDuelsSeen(kid: IUser): Promise<{ ok: true }> {
  await Duel.updateMany({ fromId: kid._id, status: 'done', seen: false }, { $set: { seen: true } });
  return { ok: true };
}
