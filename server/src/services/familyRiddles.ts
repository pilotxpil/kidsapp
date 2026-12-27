/** Riddles a parent writes for their own kids. They wait on the kid's home until answered. */
import {
  FAMILY_RIDDLE_ATTEMPTS,
  FAMILY_RIDDLE_MAX_ANSWER,
  FAMILY_RIDDLE_MAX_OPEN,
  FAMILY_RIDDLE_MAX_PROMPT,
  FAMILY_RIDDLE_POINTS,
  familyAnswerMatches,
  type BadgeUnlock,
  type KidFamilyRiddle,
  type ParentFamilyRiddle,
} from '@kidsapp/shared';
import { User, type IUser } from '../models/User';
import { FamilyRiddle, type IFamilyRiddle } from '../models/FamilyPlay';
import { todayString } from '../utils/format';
import { awardPoints } from './gamification';
import { winExtras, type WinExtras } from './playRewards';
import { isId } from './siblings';
import { pushToFamilyParents, pushToUsers } from './push';

type Fail = { ok: false; error: string };

const attemptsFor = (r: IFamilyRiddle) => (r.choices.length ? 1 : FAMILY_RIDDLE_ATTEMPTS);

function toKid(r: IFamilyRiddle): KidFamilyRiddle {
  return {
    id: String(r._id),
    from: r.from,
    prompt: r.prompt,
    choices: [...r.choices],
    points: r.points,
    status: r.status,
    attempts: r.guesses.length,
    maxAttempts: attemptsFor(r),
    ...(r.status !== 'open' ? { answer: r.answer } : {}),
  };
}

const toParent = (r: IFamilyRiddle): ParentFamilyRiddle => ({
  ...toKid(r),
  answer: r.answer,
  kidId: String(r.kidId),
  guesses: [...r.guesses],
  createdAt: r.createdAt.toISOString(),
});

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().replace(/[ \t]+/g, ' ').slice(0, max) : '');

export async function createFamilyRiddle(parentId: string, familyId: string, body: unknown): Promise<Fail | { ok: true; riddles: ParentFamilyRiddle[] }> {
  const raw = (body ?? {}) as Record<string, unknown>;
  const prompt = text(raw.prompt, FAMILY_RIDDLE_MAX_PROMPT);
  const answer = text(raw.answer, FAMILY_RIDDLE_MAX_ANSWER);
  if (!prompt) return { ok: false, error: 'כתבו את החידה' };
  if (!answer || !familyAnswerMatches(answer, answer)) return { ok: false, error: 'כתבו את התשובה הנכונה' };
  const wrong = [...new Set((Array.isArray(raw.wrong) ? raw.wrong : []).map((w) => text(w, FAMILY_RIDDLE_MAX_ANSWER)).filter(Boolean))].slice(0, 3);
  if (wrong.some((w) => familyAnswerMatches(answer, w))) return { ok: false, error: 'תשובה שגויה זהה לתשובה הנכונה' };
  const points = Number(raw.points);
  if (!(FAMILY_RIDDLE_POINTS as readonly number[]).includes(points)) return { ok: false, error: 'בחרו כמה מטבעות' };
  const ids = [...new Set((Array.isArray(raw.kidIds) ? raw.kidIds : []).filter(isId))];
  const kids = ids.length ? await User.find({ _id: { $in: ids }, familyId, role: 'kid' }) : [];
  if (!kids.length) return { ok: false, error: 'בחרו למי החידה' };
  for (const kid of kids) {
    const open = await FamilyRiddle.countDocuments({ kidId: kid._id, status: 'open' });
    if (open >= FAMILY_RIDDLE_MAX_OPEN) return { ok: false, error: `ל${kid.displayName} כבר מחכות ${FAMILY_RIDDLE_MAX_OPEN} חידות` };
  }
  const parent = await User.findById(parentId).select('displayName');
  const from = parent?.displayName ?? 'ההורים';
  const list = await FamilyRiddle.create(
    kids.map((kid) => ({
      familyId,
      kidId: kid._id,
      parentId,
      from,
      prompt,
      answer,
      choices: wrong.length ? [answer, ...wrong].sort(() => Math.random() - 0.5) : [],
      points,
    }))
  );
  pushToUsers(kids.map((k) => String(k._id)), { title: `חידה מ${from}! 💌`, body: prompt.slice(0, 110), data: { type: 'family_riddle' } });
  return { ok: true, riddles: list.map(toParent) };
}

export async function listFamilyRiddles(familyId: string): Promise<ParentFamilyRiddle[]> {
  return (await FamilyRiddle.find({ familyId }).sort({ createdAt: -1 }).limit(40)).map(toParent);
}

export async function deleteFamilyRiddle(familyId: string, id: unknown): Promise<Fail | { ok: true }> {
  const r = isId(id) ? await FamilyRiddle.deleteOne({ _id: id, familyId }) : null;
  return r?.deletedCount ? { ok: true } : { ok: false, error: 'החידה לא נמצאה' };
}

/** Open ones, and those finished today so the card doesn't vanish under the kid's finger. */
export async function kidFamilyRiddles(kid: IUser): Promise<KidFamilyRiddle[]> {
  const list = await FamilyRiddle.find({ kidId: kid._id, $or: [{ status: 'open' }, { doneDate: todayString() }] })
    .sort({ createdAt: 1 })
    .limit(10);
  return list.map(toKid);
}

export async function guessFamilyRiddle(
  kid: IUser,
  id: unknown,
  raw: unknown
): Promise<
  Fail | ({ ok: true; correct: boolean; riddle: KidFamilyRiddle; pointsAwarded?: number; points?: number; level?: number; xp?: number; newBadges?: BadgeUnlock[] } & WinExtras)
> {
  const guess = text(raw, FAMILY_RIDDLE_MAX_ANSWER);
  if (!guess) return { ok: false, error: 'כתבו תשובה' };
  const r = isId(id) ? await FamilyRiddle.findOne({ _id: id, kidId: kid._id }) : null;
  if (!r) return { ok: false, error: 'החידה לא נמצאה' };
  if (r.status !== 'open') return { ok: true, correct: r.status === 'won', riddle: toKid(r) };
  const correct = (r.choices.length ? guess === r.answer : familyAnswerMatches(r.answer, guess));
  const status = correct ? 'won' : r.guesses.length + 1 >= attemptsFor(r) ? 'missed' : 'open';
  // Guarded by the number of guesses, so a double tap can't be paid twice.
  const saved = await FamilyRiddle.findOneAndUpdate(
    { _id: r._id, status: 'open', guesses: { $size: r.guesses.length } },
    { $push: { guesses: guess }, $set: { status, ...(status === 'open' ? {} : { doneDate: todayString() }) } },
    { new: true }
  );
  if (!saved) return { ok: false, error: 'רגע, נסו שוב' };
  if (status !== 'open') {
    pushToFamilyParents(String(kid.familyId), {
      title: correct ? `${kid.displayName} פתר/ה את החידה שלך! 🎉` : `${kid.displayName} לא הצליח/ה הפעם`,
      body: r.prompt.slice(0, 110),
      data: { type: 'family_riddle' },
    });
  }
  if (!correct) return { ok: true, correct: false, riddle: toKid(saved) };
  const newBadges = r.points ? await awardPoints(kid, r.points, 'bonus', `חידה מ${r.from}`, String(r._id)) : [];
  // One sticker a day from these, so a long list of easy riddles is not a sticker machine.
  const wonToday = await FamilyRiddle.countDocuments({ kidId: kid._id, status: 'won', doneDate: todayString() });
  const extras = wonToday <= 1 ? await winExtras(kid, 'riddle') : {};
  return { ok: true, correct: true, riddle: toKid(saved), pointsAwarded: r.points, points: kid.points, level: kid.level, xp: kid.xp, newBadges, ...extras };
}
