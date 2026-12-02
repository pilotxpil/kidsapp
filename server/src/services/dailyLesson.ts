/**
 * The daily lesson (2.5): three questions from one built-in learning pack, right on the kid home.
 * The pack and the questions are pinned when the kid first opens it that day. Answers are graded
 * one by one with the pack's own checker; finishing pays a base plus a bit per correct answer.
 */
import {
  DAILY_LESSON_POINTS,
  DAILY_LESSON_POINTS_PER_CORRECT,
  DAILY_LESSON_SIZE,
  LEARNING_CATEGORIES,
  type BadgeUnlock,
  type DailyLessonAnswerResult,
  type KidDailyLesson,
  type LearningActivity,
  type LearningPack,
} from '@kidsapp/shared';
import type { IUser } from '../models/User';
import { DailyLesson, type IDailyLesson } from '../models/KidPlay';
import { FamilyHiddenLearningPack } from '../models/FamilyHiddenLearningPack';
import { todayString } from '../utils/format';
import { awardPoints } from './gamification';
import { activePacks, packById } from './contentStore';
import { checkAnswer, toPublicActivity } from './learningPacks';
import { winExtras } from './playRewards';

const PLAYABLE = new Set(['multiple_choice', 'select_all', 'open_words']);

function hashUint(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function playable(pack: LearningPack): LearningActivity[] {
  return pack.activities.filter((a) => PLAYABLE.has(a.type));
}

async function choosePack(kid: IUser, date: string): Promise<LearningPack | null> {
  const hidden = new Set((await FamilyHiddenLearningPack.find({ familyId: kid.familyId }).select('packId')).map((h) => h.packId));
  const usable = activePacks().filter((p) => !hidden.has(p.id) && p.kind !== 'reading' && playable(p).length >= DAILY_LESSON_SIZE);
  if (!usable.length) return null;
  const grade = kid.grade;
  const exact = grade ? usable.filter((p) => p.grade === grade) : [];
  const near = grade ? usable.filter((p) => !p.grade || Math.abs(p.grade - grade) <= 1) : [];
  const pool = exact.length ? exact : near.length ? near : usable;
  return pool[hashUint(`${kid._id.toString()}:${date}:lesson`) % pool.length]!;
}

function pickActivities(kid: IUser, date: string, pack: LearningPack): string[] {
  const list = playable(pack);
  const seed = hashUint(`${kid._id.toString()}:${date}:lesson:${pack.id}`);
  const start = seed % list.length;
  return Array.from({ length: DAILY_LESSON_SIZE }, (_, i) => list[(start + i) % list.length]!.id);
}

function payload(doc: IDailyLesson, pack: LearningPack): KidDailyLesson {
  const correct = doc.answers.filter((a) => a.correct).length;
  return {
    date: doc.date,
    packId: pack.id,
    packTitle: pack.title.he,
    packIcon: LEARNING_CATEGORIES[pack.category]?.icon ?? '📚',
    activities: doc.activityIds
      .map((id) => pack.activities.find((a) => a.id === id))
      .filter((a): a is LearningActivity => !!a)
      .map(toPublicActivity),
    answers: doc.answers.map((a) => ({ activityId: a.activityId, correct: a.correct })),
    status: doc.status,
    points: DAILY_LESSON_POINTS + (doc.status === 'done' ? correct : doc.activityIds.length) * DAILY_LESSON_POINTS_PER_CORRECT,
  };
}

async function lessonFor(kid: IUser, date: string): Promise<{ doc: IDailyLesson; pack: LearningPack } | null> {
  const existing = await DailyLesson.findOne({ kidId: kid._id, date });
  if (existing) {
    const pack = packById(existing.packId);
    if (pack) return { doc: existing, pack };
  }
  const pack = await choosePack(kid, date);
  if (!pack) return null;
  if (existing) {
    // The pinned pack disappeared: re-pin today's lesson to a fresh pack.
    existing.packId = pack.id;
    existing.activityIds = pickActivities(kid, date, pack);
    existing.answers = [];
    existing.status = 'open';
    await existing.save();
    return { doc: existing, pack };
  }
  try {
    const doc = await DailyLesson.create({
      kidId: kid._id,
      familyId: kid.familyId,
      date,
      packId: pack.id,
      activityIds: pickActivities(kid, date, pack),
    });
    return { doc, pack };
  } catch {
    const doc = await DailyLesson.findOne({ kidId: kid._id, date });
    return doc ? { doc, pack: packById(doc.packId) ?? pack } : null;
  }
}

export async function getDailyLesson(kid: IUser): Promise<KidDailyLesson | null> {
  const found = await lessonFor(kid, todayString());
  return found ? payload(found.doc, found.pack) : null;
}

function correctAnswerText(activity: LearningActivity): string | undefined {
  if (activity.type === 'multiple_choice') return activity.options.find((o) => o.id === activity.answer)?.text;
  if (activity.type === 'select_all') {
    return activity.options.filter((o) => activity.answer.includes(o.id)).map((o) => o.text).join(', ');
  }
  if (activity.type === 'open_words') return activity.accept.slice(0, Math.max(activity.count, 3)).join(', ');
  return undefined;
}

export async function answerDailyLesson(
  kid: IUser,
  activityId: unknown,
  answer: unknown
): Promise<({ ok: true; newBadges?: BadgeUnlock[] } & DailyLessonAnswerResult) | { ok: false; error: string }> {
  const found = await lessonFor(kid, todayString());
  if (!found) return { ok: false, error: 'אין שיעור היום' };
  const { doc, pack } = found;
  const id = typeof activityId === 'string' ? activityId : '';
  if (!doc.activityIds.includes(id)) return { ok: false, error: 'השאלה לא שייכת לשיעור של היום' };
  const activity = pack.activities.find((a) => a.id === id);
  if (!activity) return { ok: false, error: 'השאלה לא נמצאה' };
  const given = Array.isArray(answer) ? answer.map(String) : typeof answer === 'string' ? answer : '';
  if (!given.length) return { ok: false, error: 'בחרו תשובה' };

  const already = doc.answers.find((a) => a.activityId === id);
  const correct = already ? already.correct : checkAnswer(activity, given);
  const feedback = {
    correct,
    ...(activity.explanation?.he ? { explanation: activity.explanation.he } : {}),
    ...(correct ? {} : { correctAnswer: correctAnswerText(activity) }),
  };
  if (already) return { ok: true, ...feedback, lesson: payload(doc, pack) };

  // Atomic: only the first answer to this question counts.
  const updated = await DailyLesson.findOneAndUpdate(
    { _id: doc._id, 'answers.activityId': { $ne: id } },
    { $push: { answers: { activityId: id, correct } } },
    { new: true }
  );
  if (!updated) {
    const fresh = (await DailyLesson.findById(doc._id))!;
    return { ok: true, ...feedback, lesson: payload(fresh, pack) };
  }

  const finished = updated.activityIds.every((a) => updated.answers.some((x) => x.activityId === a));
  if (!finished) return { ok: true, ...feedback, lesson: payload(updated, pack) };

  const closed = await DailyLesson.findOneAndUpdate({ _id: doc._id, status: 'open' }, { $set: { status: 'done' } }, { new: true });
  if (!closed) return { ok: true, ...feedback, lesson: payload(updated, pack) };

  const right = closed.answers.filter((a) => a.correct).length;
  const pointsAwarded = DAILY_LESSON_POINTS + right * DAILY_LESSON_POINTS_PER_CORRECT;
  const newBadges = await awardPoints(kid, pointsAwarded, 'bonus', 'שיעור יומי', closed._id.toString());
  const extras = await winExtras(kid, 'lesson');
  return {
    ok: true,
    ...feedback,
    lesson: payload(closed, pack),
    pointsAwarded,
    points: kid.points,
    level: kid.level,
    xp: kid.xp,
    newBadges,
    ...extras,
  };
}
