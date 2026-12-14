/**
 * The champion riddle: a bonus riddle that unlocks once both of today's riddles were answered.
 * The kid types the answer (no choices) and has CHAMPION_MAX_ATTEMPTS tries. It is picked from
 * riddles flagged `champion` at the kid's adapted level, never one the kid already answered.
 */
import {
  CHAMPION_MAX_ATTEMPTS,
  CHAMPION_RIDDLE_POINTS,
  riddleGuessMatches,
  type BadgeUnlock,
  type DailyRiddleEntry,
  type KidChampionRiddle,
  type ParentChampionRiddleKid,
} from '@kidsapp/shared';
import type { IUser } from '../models/User';
import { DailyRiddleClaim, type IDailyRiddleClaim } from '../models/DailyRiddleClaim';
import { todayString } from '../utils/format';
import { awardPoints } from './gamification';
import { championRiddlesFor, riddleById } from './contentStore';
import { kidRiddleGrade } from './dailyRiddle';
import { clientShowsRiddleImages } from '../utils/clientContext';
import { winExtras, type WinExtras } from './playRewards';

function hashUint(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function stateFrom(claims: IDailyRiddleClaim[]) {
  const answered = (slot: string) => claims.some((c) => (c.slot ?? 'math') === slot && c.status !== 'open');
  return {
    unlocked: answered('math') && answered('language'),
    claim: claims.find((c) => c.slot === 'champion') ?? null,
  };
}

async function todayState(kid: IUser, date: string) {
  return stateFrom(await DailyRiddleClaim.find({ kidId: kid._id, date }));
}

/**
 * `showImages` defaults to what the calling app can draw. The parent view passes true: every kid
 * app that has the champion riddle (2.5+) draws uploaded pictures, so it gets the same pick.
 */
async function pickChampion(kid: IUser, date: string, showImages = clientShowsRiddleImages()): Promise<DailyRiddleEntry | null> {
  const played = new Set((await DailyRiddleClaim.find({ kidId: kid._id }).select('riddleId')).map((c) => c.riddleId));
  const grade = await kidRiddleGrade(kid);
  const pool = championRiddlesFor(grade).filter((r) => (showImages || r.visual?.kind !== 'image') && !played.has(r.id));
  if (!pool.length) return null;
  // Prefer the hardest ones that still fit.
  const hard = grade ? pool.filter((r) => (r.minGrade ?? 0) >= grade - 1) : [];
  const source = hard.length ? hard : pool;
  return source[hashUint(`${kid._id.toString()}:${date}:champion`) % source.length]!;
}

function payload(date: string, entry: DailyRiddleEntry | null, claim: IDailyRiddleClaim | null, unlocked: boolean): KidChampionRiddle {
  const base = { date, points: CHAMPION_RIDDLE_POINTS, maxAttempts: CHAMPION_MAX_ATTEMPTS, attempts: claim?.attempts ?? 0 };
  if (!unlocked || !entry) return { ...base, status: 'locked' };
  const status = claim?.status === 'won' ? 'won' : claim?.status === 'missed' ? 'missed' : 'open';
  const done = status !== 'open';
  return {
    ...base,
    status,
    id: entry.id,
    track: entry.track,
    cat: entry.cat,
    prompt: entry.prompt,
    ...(entry.extra ? { extra: entry.extra } : {}),
    ...(entry.visual ? { visual: entry.visual } : {}),
    ...((claim?.attempts ?? 0) > 0 || done ? { hint: entry.hint } : {}),
    guesses: claim?.guesses ?? [],
    ...(done ? { answer: entry.answer, why: entry.why } : {}),
  };
}

export async function getChampionRiddle(kid: IUser): Promise<KidChampionRiddle> {
  const date = todayString();
  const { unlocked, claim } = await todayState(kid, date);
  if (!unlocked) return payload(date, null, null, false);
  const entry = claim ? riddleById(claim.riddleId) ?? null : await pickChampion(kid, date);
  return payload(date, entry, claim, true);
}

export async function guessChampionRiddle(
  kid: IUser,
  raw: unknown
): Promise<
  | ({ ok: true; correct: boolean; champion: KidChampionRiddle; pointsAwarded?: number; points?: number; level?: number; xp?: number; newBadges?: BadgeUnlock[] } & WinExtras)
  | { ok: false; error: string }
> {
  const guess = typeof raw === 'string' ? raw.trim().slice(0, 60) : '';
  if (!guess) return { ok: false, error: 'כתבו תשובה' };
  const date = todayString();
  const { unlocked, claim: existing } = await todayState(kid, date);
  if (!unlocked) return { ok: false, error: 'קודם פתרו את שתי החידות של היום' };
  const entry = existing ? riddleById(existing.riddleId) ?? null : await pickChampion(kid, date);
  if (!entry) return { ok: false, error: 'אין חידת אלוף היום' };
  if (existing && existing.status !== 'open') {
    return { ok: true, correct: existing.status === 'won', champion: payload(date, entry, existing, true) };
  }

  let claim = existing;
  if (!claim) {
    try {
      claim = await DailyRiddleClaim.create({
        kidId: kid._id,
        familyId: kid.familyId,
        date,
        slot: 'champion',
        riddleId: entry.id,
        status: 'open',
        attempts: 0,
        guesses: [],
      });
    } catch {
      claim = await DailyRiddleClaim.findOne({ kidId: kid._id, date, slot: 'champion' });
      if (!claim) throw new Error('champion claim race');
    }
  }

  const correct = riddleGuessMatches(entry, guess);
  claim.attempts += 1;
  claim.guess = guess;
  claim.guesses = [...(claim.guesses ?? []), guess];
  if (correct) claim.status = 'won';
  else if (claim.attempts >= CHAMPION_MAX_ATTEMPTS) claim.status = 'missed';
  await claim.save();

  if (!correct) return { ok: true, correct: false, champion: payload(date, entry, claim, true) };

  const newBadges = await awardPoints(kid, CHAMPION_RIDDLE_POINTS, 'bonus', 'חידת אלוף', claim._id.toString());
  const extras = await winExtras(kid, 'champion');
  return {
    ok: true,
    correct: true,
    champion: payload(date, entry, claim, true),
    pointsAwarded: CHAMPION_RIDDLE_POINTS,
    points: kid.points,
    level: kid.level,
    xp: kid.xp,
    newBadges,
    ...extras,
  };
}

/** Parent dashboard: today's champion riddle for every kid who unlocked it, with every try. */
export async function listFamilyChampionRiddles(kids: IUser[]): Promise<ParentChampionRiddleKid[]> {
  if (!kids.length) return [];
  const date = todayString();
  const claims = await DailyRiddleClaim.find({ kidId: { $in: kids.map((k) => k._id) }, date });
  const out: ParentChampionRiddleKid[] = [];
  for (const kid of kids) {
    const { unlocked, claim } = stateFrom(claims.filter((c) => c.kidId.toString() === kid._id.toString()));
    if (!unlocked) continue;
    const entry = claim ? riddleById(claim.riddleId) ?? null : await pickChampion(kid, date, true);
    if (!entry) continue;
    const status = claim?.status === 'won' ? 'won' : claim?.status === 'missed' ? 'missed' : 'open';
    const done = status !== 'open';
    const visual = entry.visual?.kind === 'image' && !clientShowsRiddleImages() ? undefined : entry.visual;
    out.push({
      kidId: kid._id.toString(),
      date,
      status,
      id: entry.id,
      track: entry.track,
      cat: entry.cat,
      prompt: entry.prompt,
      ...(entry.extra ? { extra: entry.extra } : {}),
      ...(visual ? { visual } : {}),
      points: CHAMPION_RIDDLE_POINTS,
      attempts: claim?.attempts ?? 0,
      maxAttempts: CHAMPION_MAX_ATTEMPTS,
      guesses: claim?.guesses?.length ? claim.guesses : claim?.guess ? [claim.guess] : [],
      kid: { displayName: kid.displayName, avatar: kid.avatar || '🎮' },
      ...(done ? { answer: entry.answer, why: entry.why } : {}),
    });
  }
  return out;
}
