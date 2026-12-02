/**
 * The first-week quest (2.5): seven starter steps, one unlocking per day, each paying coins once
 * its condition is met, then a chest. Only kids whose account is new when they first see it get
 * one. Step conditions are read from existing data since the quest's first day.
 */
import {
  WELCOME_QUEST_CHEST_COINS,
  WELCOME_QUEST_MAX_ACCOUNT_DAYS,
  WELCOME_QUEST_STEPS,
  type KidWelcomeQuest,
  type WelcomeQuestClaimResult,
  type WelcomeQuestStepId,
} from '@kidsapp/shared';
import type { IUser } from '../models/User';
import { WelcomeQuest, WordGame, DailyLesson, type IWelcomeQuest } from '../models/KidPlay';
import { PointTransaction } from '../models/PointTransaction';
import { DailyRiddleClaim } from '../models/DailyRiddleClaim';
import { DailyWordClaim } from '../models/DailyWordClaim';
import { TaskCompletion } from '../models/TaskCompletion';
import { todayString } from '../utils/format';
import { awardPoints } from './gamification';
import { distinctStickerCount, dropSticker } from './stickers';
import { petWasFed } from './pet';

const DAY = 86400000;

function dayOf(quest: IWelcomeQuest, today: string): number {
  return Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${quest.startDate}T00:00:00Z`)) / DAY) + 1;
}

async function questFor(kid: IUser): Promise<IWelcomeQuest | null> {
  const existing = await WelcomeQuest.findOne({ kidId: kid._id });
  if (existing) return existing;
  const ageDays = (Date.now() - new Date(kid.createdAt).getTime()) / DAY;
  if (!(ageDays <= WELCOME_QUEST_MAX_ACCOUNT_DAYS)) return null;
  try {
    return await WelcomeQuest.create({ kidId: kid._id, familyId: kid.familyId, startDate: todayString() });
  } catch {
    return WelcomeQuest.findOne({ kidId: kid._id });
  }
}

async function doneSteps(kid: IUser, quest: IWelcomeQuest): Promise<Set<WelcomeQuestStepId>> {
  const since = new Date(`${quest.startDate}T00:00:00Z`);
  const from = quest.startDate;
  const [gift, riddle, task, wordGame, wordClaim, lesson, fed, stickers] = await Promise.all([
    PointTransaction.exists({
      kidId: kid._id,
      createdAt: { $gte: since },
      $or: [{ type: 'daily' }, { type: 'bonus', description: { $in: ['גלגל מזל', 'תיבת אוצר'] } }],
    }),
    DailyRiddleClaim.exists({ kidId: kid._id, status: 'won', date: { $gte: from } }),
    TaskCompletion.exists({ kidId: kid._id, submittedAt: { $gte: since } }),
    WordGame.exists({ kidId: kid._id, status: 'won', date: { $gte: from } }),
    DailyWordClaim.exists({ kidId: kid._id, status: 'approved', date: { $gte: from } }),
    DailyLesson.exists({ kidId: kid._id, status: 'done', date: { $gte: from } }),
    petWasFed(kid._id),
    distinctStickerCount(kid._id),
  ]);
  const done = new Set<WelcomeQuestStepId>();
  if (gift) done.add('gift');
  if (riddle) done.add('riddle');
  if (task) done.add('task');
  if (wordGame || wordClaim) done.add('word');
  if (lesson) done.add('lesson');
  if (fed) done.add('pet');
  if (stickers >= 5) done.add('stickers');
  return done;
}

async function toPayload(kid: IUser, quest: IWelcomeQuest): Promise<KidWelcomeQuest> {
  const day = dayOf(quest, todayString());
  const done = await doneSteps(kid, quest);
  const steps = WELCOME_QUEST_STEPS.map((step, i) => {
    const unlockDay = i + 1;
    if (day < unlockDay) return { ...step, state: 'locked' as const, unlocksInDays: unlockDay - day };
    if (quest.claimed.includes(step.id)) return { ...step, state: 'claimed' as const };
    return { ...step, state: done.has(step.id) ? ('ready' as const) : ('todo' as const) };
  });
  const allClaimed = steps.every((s) => s.state === 'claimed');
  return {
    day,
    steps,
    chest: quest.chestClaimed ? 'claimed' : allClaimed ? 'ready' : 'locked',
    chestCoins: WELCOME_QUEST_CHEST_COINS,
  };
}

/** null when the kid has no quest (older account) or already opened the chest. */
export async function getWelcomeQuest(kid: IUser): Promise<KidWelcomeQuest | null> {
  const quest = await questFor(kid);
  if (!quest || quest.chestClaimed) return null;
  return toPayload(kid, quest);
}

type ClaimOutcome = { ok: true; result: WelcomeQuestClaimResult } | { ok: false; error: string };

export async function claimQuestStep(kid: IUser, stepId: unknown): Promise<ClaimOutcome> {
  const quest = await questFor(kid);
  if (!quest || quest.chestClaimed) return { ok: false, error: 'אין מסע פעיל' };
  const step = WELCOME_QUEST_STEPS.find((s) => s.id === stepId);
  if (!step) return { ok: false, error: 'שלב לא קיים' };
  const state = (await toPayload(kid, quest)).steps.find((s) => s.id === step.id)!.state;
  if (state === 'locked') return { ok: false, error: 'השלב הזה עוד נעול' };
  if (state === 'claimed') return { ok: false, error: 'כבר קיבלתם את הפרס הזה' };
  if (state !== 'ready') return { ok: false, error: 'קודם השלימו את השלב' };
  const marked = await WelcomeQuest.findOneAndUpdate({ _id: quest._id, claimed: { $ne: step.id } }, { $addToSet: { claimed: step.id } }, { new: true });
  if (!marked) return { ok: false, error: 'כבר קיבלתם את הפרס הזה' };
  await awardPoints(kid, step.coins, 'bonus', `מסע הפתיחה: ${step.title}`);
  return {
    ok: true,
    result: { quest: await toPayload(kid, marked), pointsAwarded: step.coins, points: kid.points, level: kid.level, xp: kid.xp },
  };
}

export async function openQuestChest(kid: IUser): Promise<ClaimOutcome> {
  const quest = await questFor(kid);
  if (!quest || quest.chestClaimed) return { ok: false, error: 'אין תיבה לפתוח' };
  if (WELCOME_QUEST_STEPS.some((s) => !quest.claimed.includes(s.id))) return { ok: false, error: 'קודם השלימו את כל שבעת השלבים' };
  const marked = await WelcomeQuest.findOneAndUpdate({ _id: quest._id, chestClaimed: false }, { $set: { chestClaimed: true } });
  if (!marked) return { ok: false, error: 'התיבה כבר נפתחה' };
  await awardPoints(kid, WELCOME_QUEST_CHEST_COINS, 'bonus', 'מסע הפתיחה: תיבת האוצר');
  const sticker = await dropSticker(kid, 'quest').catch(() => undefined);
  return {
    ok: true,
    result: { quest: null, pointsAwarded: WELCOME_QUEST_CHEST_COINS, ...(sticker ? { sticker } : {}), points: kid.points, level: kid.level, xp: kid.xp },
  };
}
