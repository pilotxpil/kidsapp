/**
 * Daily riddles: every kid gets two per day, one math and one language (slots).
 * Riddles come from the database through the content store; see pickFromPool for the order.
 * A missed riddle (whose answer the kid has already seen) returns only once no unanswered ones
 * are left, and a solved one only once every riddle of that track was solved.
 *
 * Backward compatibility: callers that don't pass a slot (app builds before 2.2) get the
 * math riddle, which is picked exactly like the single riddle used to be.
 */
import {
  DAILY_RIDDLE_POINTS,
  RIDDLE_APPEAL_DAYS,
  RIDDLE_TRACKS,
  activeRiddleEvent,
  riddleGuessMatches,
  seededShuffle,
  type BadgeUnlock,
  type DailyRiddleAppeal,
  type DailyRiddleEntry,
  type DailyRiddlePlayStatus,
  type KidDailyRiddle,
  type ParentDailyRiddleKid,
  type RiddleTrack,
  type RiddleVisual,
} from '@kidsapp/shared';
import { IUser, User } from '../models/User';
import { DailyRiddleClaim, IDailyRiddleClaim } from '../models/DailyRiddleClaim';
import { todayString } from '../utils/format';
import { awardPoints } from './gamification';
import { eventRiddlesFor, riddleById, riddlesFor } from './contentStore';
import { clientShowsRiddleImages } from '../utils/clientContext';
import { winExtras, type WinExtras } from './playRewards';
import { addDays } from './riddleBoard';

/** Uploaded pictures go only to apps that can show them (older ones would draw the forest). */
function visibleVisual(v: RiddleVisual | undefined): RiddleVisual | undefined {
  if (v?.kind === 'image' && !clientShowsRiddleImages()) return undefined;
  return v;
}

export function parseSlot(raw: unknown): RiddleTrack {
  return raw === 'language' ? 'language' : 'math';
}

function hashUint(kidId: string, date: string, slot: RiddleTrack, extra = ''): number {
  // The math slot keeps the original salt so in-flight days pick the same riddle as before.
  const str = `${kidId}:${date}:daily-riddle${slot === 'math' ? '' : `:${slot}`}${extra}`;
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const FALLBACK: DailyRiddleEntry = {
  id: 'fallback-2plus2',
  track: 'math',
  cat: 'math',
  prompt: 'כמה זה 2 + 2?',
  hint: 'ספרו על האצבעות.',
  answer: '4',
  why: '2 + 2 = 4.',
  choices: ['3', '4', '5', '22'],
};

/** The difficulty follows the kid's latest answers on each track. */
const ADAPT_WINDOW = 10;
const ADAPT_MIN_ANSWERS = 6;

type ClaimLike = { riddleId: string; status: string; slot?: string | null; date: string };

/**
 * Riddles a kid already answered (`played`), the ones among them they solved (`won`), and the
 * latest results per track, newest first.
 */
type RiddleHistory = { played: Set<string>; won: Set<string>; recent: Record<RiddleTrack, boolean[]> };

function historyFrom(claims: ClaimLike[]): RiddleHistory {
  const history: RiddleHistory = { played: new Set(), won: new Set(), recent: { math: [], language: [] } };
  const newestFirst = [...claims].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  for (const c of newestFirst) {
    history.played.add(c.riddleId);
    if (c.status === 'won') history.won.add(c.riddleId);
    const track = c.slot ?? 'math';
    if ((track === 'math' || track === 'language') && c.status !== 'open') {
      const list = history.recent[track];
      if (list.length < ADAPT_WINDOW) list.push(c.status === 'won');
    }
  }
  return history;
}

const NO_HISTORY = historyFrom([]);

/** The grade riddles are picked for: one up after a run of wins, one down after a run of misses. */
export function effectiveGrade(grade: number | undefined | null, recent: boolean[]): number | undefined {
  if (!grade) return undefined;
  if (recent.length < ADAPT_MIN_ANSWERS) return grade;
  const rate = recent.filter(Boolean).length / recent.length;
  if (rate >= 0.8) return Math.min(6, grade + 1);
  if (rate <= 0.34) return Math.max(1, grade - 1);
  return grade;
}

/**
 * Today's riddle for a track. While a seasonal event runs, its riddles come first. Otherwise:
 * never-answered riddles written for the kid's (adapted) level, then any never-answered one,
 * then missed ones, then everything.
 */
function pickFromPool(kid: IUser, date: string, slot: RiddleTrack, history: RiddleHistory): DailyRiddleEntry {
  const showImages = clientShowsRiddleImages();
  const visible = (r: DailyRiddleEntry) => showImages || r.visual?.kind !== 'image';
  const grade = effectiveGrade(kid.grade, history.recent[slot]);
  const seed = hashUint(kid._id.toString(), date, slot);

  const event = activeRiddleEvent(date);
  if (event) {
    const seasonal = eventRiddlesFor(event.id, slot, grade).filter((r) => visible(r) && !history.played.has(r.id));
    if (seasonal.length) return seasonal[seed % seasonal.length];
  }

  const all = riddlesFor(slot, grade).filter(visible);
  if (!all.length) return FALLBACK;
  const fresh = all.filter((r) => !history.played.has(r.id));
  const onLevel = grade && grade >= 4 ? fresh.filter((r) => (r.minGrade ?? 0) >= grade - 1) : [];
  const unsolved = all.filter((r) => !history.won.has(r.id));
  const source = onLevel.length ? onLevel : fresh.length ? fresh : unsolved.length ? unsolved : all;
  return source[seed % source.length];
}

async function riddleHistoryFor(kidId: string): Promise<RiddleHistory> {
  const claims = await DailyRiddleClaim.find({ kidId }).select('riddleId status slot date');
  return historyFrom(claims);
}

/** The kid's adapted grade over both tracks together (used for the champion riddle). */
export async function kidRiddleGrade(kid: IUser): Promise<number | undefined> {
  const history = await riddleHistoryFor(kid._id.toString());
  return effectiveGrade(kid.grade, [...history.recent.math, ...history.recent.language]);
}

function kidAppeal(appeal?: string): DailyRiddleAppeal | undefined {
  if (appeal === 'pending' || appeal === 'rejected') return appeal;
  return undefined;
}

function playStatus(claim: { status: string; attempts: number; appeal?: string } | null): DailyRiddlePlayStatus {
  if (!claim) return 'open';
  if (claim.status === 'won') return 'won';
  if (claim.appeal === 'pending') return 'appealed';
  if (claim.status === 'missed' || claim.attempts > 0) return 'missed';
  return 'open';
}

function toKidPayload(
  date: string,
  slot: RiddleTrack,
  entry: DailyRiddleEntry,
  status: DailyRiddlePlayStatus,
  attempts: number,
  kidId: string,
  extra?: { guess?: string; appeal?: string }
): KidDailyRiddle {
  const payload: KidDailyRiddle = {
    date,
    slot,
    id: entry.id,
    cat: entry.cat,
    prompt: entry.prompt,
    extra: entry.extra,
    visual: visibleVisual(entry.visual),
    choices: seededShuffle(entry.choices, hashUint(kidId, date, slot, `:${entry.id}`)),
    points: DAILY_RIDDLE_POINTS,
    status,
    attempts,
    ...(entry.event ? { event: entry.event } : {}),
  };
  if (status === 'won' || status === 'missed' || status === 'appealed') {
    payload.why = entry.why;
    payload.answer = entry.answer;
    if (extra?.guess) payload.guess = extra.guess;
    const appeal = kidAppeal(extra?.appeal);
    if (appeal) payload.appeal = appeal;
  }
  return payload;
}

type Today = {
  entry: DailyRiddleEntry;
  status: DailyRiddlePlayStatus;
  attempts: number;
  guess?: string;
  appeal?: string;
  claim: IDailyRiddleClaim | null;
};

function resolveToday(kid: IUser, date: string, slot: RiddleTrack, claim: IDailyRiddleClaim | null, history: RiddleHistory): Today {
  if (claim) {
    return {
      entry: riddleById(claim.riddleId) ?? pickFromPool(kid, date, slot, history),
      status: playStatus(claim),
      attempts: claim.attempts,
      guess: claim.guess,
      appeal: claim.appeal,
      claim,
    };
  }
  return { entry: pickFromPool(kid, date, slot, history), status: 'open', attempts: 0, claim: null };
}

async function entryForKid(kid: IUser, date: string, slot: RiddleTrack): Promise<Today> {
  const [claim, history] = await Promise.all([
    DailyRiddleClaim.findOne({ kidId: kid._id, date, slot }),
    riddleHistoryFor(kid._id.toString()),
  ]);
  return resolveToday(kid, date, slot, claim, history);
}

export async function getKidDailyRiddle(kid: IUser, slot: RiddleTrack = 'math'): Promise<KidDailyRiddle> {
  const date = todayString();
  const t = await entryForKid(kid, date, slot);
  return toKidPayload(date, slot, t.entry, t.status, t.attempts, kid._id.toString(), { guess: t.guess, appeal: t.appeal });
}

export async function getKidDailyRiddles(kid: IUser): Promise<KidDailyRiddle[]> {
  const date = todayString();
  const [claims, history] = await Promise.all([
    DailyRiddleClaim.find({ kidId: kid._id, date }),
    riddleHistoryFor(kid._id.toString()),
  ]);
  return RIDDLE_TRACKS.map((slot) => {
    const t = resolveToday(kid, date, slot, claims.find((c) => (c.slot ?? 'math') === slot) ?? null, history);
    return toKidPayload(date, slot, t.entry, t.status, t.attempts, kid._id.toString(), { guess: t.guess, appeal: t.appeal });
  });
}

function toParentItem(
  kid: IUser,
  date: string,
  slot: RiddleTrack,
  entry: DailyRiddleEntry,
  status: DailyRiddlePlayStatus,
  claim: IDailyRiddleClaim | null
): ParentDailyRiddleKid {
  const revealed = status === 'won' || status === 'missed' || status === 'appealed';
  return {
    kidId: kid._id.toString(),
    date,
    slot,
    id: entry.id,
    cat: entry.cat,
    prompt: entry.prompt,
    extra: entry.extra,
    visual: visibleVisual(entry.visual),
    points: DAILY_RIDDLE_POINTS,
    status,
    kid: { displayName: kid.displayName, avatar: kid.avatar || '🎮' },
    ...(revealed ? { why: entry.why, answer: entry.answer, guess: claim?.guess, appeal: kidAppeal(claim?.appeal) } : {}),
  };
}

/** Today's two riddles for every kid. */
export async function listFamilyDailyRiddles(kids: IUser[]): Promise<ParentDailyRiddleKid[]> {
  const date = todayString();
  if (!kids.length) return [];
  const kidObjectIds = kids.map((k) => k._id);
  const [todayClaims, allClaims] = await Promise.all([
    DailyRiddleClaim.find({ kidId: { $in: kidObjectIds }, date }),
    DailyRiddleClaim.find({ kidId: { $in: kidObjectIds } }).select('kidId riddleId status slot date'),
  ]);
  const claimsByKid = new Map<string, ClaimLike[]>();
  for (const c of allClaims) {
    const id = c.kidId.toString();
    claimsByKid.set(id, [...(claimsByKid.get(id) ?? []), c]);
  }
  const historyByKid = new Map([...claimsByKid].map(([id, list]) => [id, historyFrom(list)]));

  const out: ParentDailyRiddleKid[] = [];
  for (const kid of kids) {
    const kidId = kid._id.toString();
    for (const slot of RIDDLE_TRACKS) {
      const claim = todayClaims.find((c) => c.kidId.toString() === kidId && (c.slot ?? 'math') === slot) ?? null;
      const t = resolveToday(kid, date, slot, claim, historyByKid.get(kidId) ?? NO_HISTORY);
      out.push(toParentItem(kid, date, slot, t.entry, t.status, claim));
    }
  }
  return out;
}

/** The first day whose appeals a parent can still review. */
function oldestAppealDate(today: string): string {
  return addDays(today, -RIDDLE_APPEAL_DAYS);
}

/** Appeals from the last RIDDLE_APPEAL_DAYS days before today that no parent reviewed yet, newest first. */
export async function listFamilyOlderAppeals(kids: IUser[]): Promise<ParentDailyRiddleKid[]> {
  if (!kids.length) return [];
  const today = todayString();
  const claims = await DailyRiddleClaim.find({
    kidId: { $in: kids.map((k) => k._id) },
    date: { $gte: oldestAppealDate(today), $lt: today },
    status: 'missed',
    appeal: 'pending',
  }).sort({ date: -1, createdAt: 1 });
  const kidById = new Map(kids.map((k) => [k._id.toString(), k]));
  const out: ParentDailyRiddleKid[] = [];
  for (const claim of claims) {
    const kid = kidById.get(claim.kidId.toString());
    const entry = riddleById(claim.riddleId);
    if (!kid || !entry || claim.slot === 'champion') continue;
    out.push(toParentItem(kid, claim.date, claim.slot ?? 'math', entry, 'appealed', claim));
  }
  return out;
}

export async function guessDailyRiddle(
  kid: IUser,
  guess: string,
  slot: RiddleTrack = 'math'
): Promise<
  | ({
      ok: true;
      correct: boolean;
      dailyRiddle: KidDailyRiddle;
      pointsAwarded?: number;
      points?: number;
      level?: number;
      xp?: number;
      newBadges?: BadgeUnlock[];
    } & WinExtras)
  | { ok: false; error: string }
> {
  const trimmed = typeof guess === 'string' ? guess.trim() : '';
  if (!trimmed) return { ok: false, error: 'בחרו תשובה' };

  const date = todayString();
  const kidId = kid._id.toString();
  const today = await entryForKid(kid, date, slot);
  if (today.status !== 'open') {
    return {
      ok: true,
      correct: today.status === 'won',
      dailyRiddle: toKidPayload(date, slot, today.entry, today.status, today.attempts, kidId, {
        guess: today.guess,
        appeal: today.appeal,
      }),
    };
  }

  const claim =
    today.claim ??
    (await DailyRiddleClaim.create({
      kidId: kid._id,
      familyId: kid.familyId,
      date,
      slot,
      riddleId: today.entry.id,
      status: 'open',
      attempts: 0,
    }));

  const correct = riddleGuessMatches(today.entry, trimmed);
  claim.attempts += 1;
  claim.guess = trimmed;
  claim.status = correct ? 'won' : 'missed';
  await claim.save();
  if (correct) {
    const label = slot === 'language' ? 'חידת שפה' : 'חידה יומית';
    const newBadges = await awardPoints(kid, DAILY_RIDDLE_POINTS, 'bonus', label, claim._id.toString());
    const extras = await winExtras(kid, 'riddle');
    return {
      ok: true,
      correct: true,
      dailyRiddle: toKidPayload(date, slot, today.entry, 'won', claim.attempts, kidId),
      pointsAwarded: DAILY_RIDDLE_POINTS,
      points: kid.points,
      level: kid.level,
      xp: kid.xp,
      newBadges,
      ...extras,
    };
  }
  return {
    ok: true,
    correct: false,
    dailyRiddle: toKidPayload(date, slot, today.entry, 'missed', claim.attempts, kidId, { guess: trimmed }),
  };
}

export async function appealDailyRiddle(
  kid: IUser,
  slot: RiddleTrack = 'math'
): Promise<{ ok: true; dailyRiddle: KidDailyRiddle } | { ok: false; error: string }> {
  const date = todayString();
  const kidId = kid._id.toString();
  const claim = await DailyRiddleClaim.findOne({ kidId: kid._id, date, slot });
  if (!claim || claim.status !== 'missed' || !claim.guess) {
    return { ok: false, error: 'אפשר לערער רק אחרי תשובה שלא התקבלה' };
  }
  if (claim.appeal === 'pending' || claim.appeal === 'approved') return { ok: false, error: 'הערעור כבר נשלח להורה' };
  if (claim.appeal === 'rejected') return { ok: false, error: 'ההורה כבר בדק את הערעור' };

  claim.appeal = 'pending';
  await claim.save();
  const history = await riddleHistoryFor(kidId);
  const entry = riddleById(claim.riddleId) ?? pickFromPool(kid, date, slot, history);
  return {
    ok: true,
    dailyRiddle: toKidPayload(date, slot, entry, 'appealed', claim.attempts, kidId, { guess: claim.guess, appeal: 'pending' }),
  };
}

/**
 * A parent accepts or rejects an appeal from today or the last RIDDLE_APPEAL_DAYS days.
 * 2.6.2+ sends the appeal's `date`. Older apps send none: today's appeal is reviewed first, then
 * the newest older one, which is the order the dashboard lists them in. Apps before 2.2 send no
 * slot either: whichever riddle has the pending appeal.
 */
export async function reviewDailyRiddleAppeal(
  familyId: string,
  kidId: string,
  action: 'approve' | 'reject',
  slot?: RiddleTrack,
  date?: string
): Promise<{ ok: true; points?: number } | { ok: false; error: string }> {
  const kid = await User.findOne({ _id: kidId, familyId, role: 'kid' });
  if (!kid) return { ok: false, error: 'ילד לא נמצא' };

  const today = todayString();
  const oldest = oldestAppealDate(today);
  if (date && (date < oldest || date > today)) {
    return { ok: false, error: `אפשר לבדוק ערעור עד ${RIDDLE_APPEAL_DAYS} ימים אחרי שנשלח` };
  }
  const claim = await DailyRiddleClaim.findOne({
    kidId: kid._id,
    familyId,
    date: date ?? { $gte: oldest, $lte: today },
    appeal: 'pending',
    ...(slot ? { slot } : {}),
  }).sort({ date: -1 });
  if (!claim || claim.status === 'won') return { ok: false, error: 'אין ערעור ממתין' };

  if (action === 'reject') {
    claim.appeal = 'rejected';
    await claim.save();
    return { ok: true };
  }
  claim.status = 'won';
  claim.appeal = 'approved';
  await claim.save();
  await awardPoints(kid, DAILY_RIDDLE_POINTS, 'bonus', 'ערעור חידה יומית', claim._id.toString());
  return { ok: true, points: kid.points };
}
