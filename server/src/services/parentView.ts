/** Parent home (2.6): each kid's day in the play layer, and the family's week. */
import { PET_STAGES, petLevelFor, petStageFor, type FamilyWeekKid, type KidToday, type PetMood } from '@kidsapp/shared';
import type { IUser } from '../models/User';
import { Task } from '../models/Task';
import { TaskCompletion } from '../models/TaskCompletion';
import { PointTransaction } from '../models/PointTransaction';
import { DailyRiddleClaim } from '../models/DailyRiddleClaim';
import { DailyLesson, KidAlbum, KidPet, WordGame } from '../models/KidPlay';
import { DailyWordClaim } from '../models/DailyWordClaim';
import { todayString } from '../utils/format';
import { riddleStatsFor, streaksFrom, weekStartOf } from './riddleBoard';

const HOUR = 3600_000;

/** Pet mood as of now, without writing (same decay as services/pet.ts). */
function petPeek(pet: { name: string; xp: number; fullness: number; joy: number; decayAt: Date }) {
  const hours = Math.max(0, (Date.now() - pet.decayAt.getTime()) / HOUR);
  const fullness = pet.fullness - hours * (20 / 24);
  const joy = pet.joy - hours * (15 / 24);
  const mood: PetMood = fullness < 35 ? 'hungry' : joy < 35 ? 'sad' : 'happy';
  const stage = petStageFor(pet.xp);
  return { name: pet.name, stage: stage.stage, stageName: PET_STAGES[stage.stage]!.name, mood, level: petLevelFor(pet.xp).level };
}

export async function kidsToday(kids: IUser[]): Promise<KidToday[]> {
  if (!kids.length) return [];
  const today = todayString();
  const dayStart = new Date(`${today}T00:00:00Z`);
  const ids = kids.map((k) => k._id);
  const [tasks, completions, claims, wonClaims, words, wordClaims, lessons, pets, albums, coins] = await Promise.all([
    Task.find({ assignedTo: { $in: ids }, isActive: true, recurrence: 'daily' }).select('_id assignedTo'),
    TaskCompletion.find({ kidId: { $in: ids }, submittedAt: { $gte: dayStart }, status: { $in: ['pending', 'approved'] } }).select('kidId taskId'),
    DailyRiddleClaim.find({ kidId: { $in: ids }, date: today }).select('kidId slot status'),
    DailyRiddleClaim.find({ kidId: { $in: ids }, status: 'won', date: { $gte: new Date(Date.now() - 90 * 24 * HOUR).toISOString().slice(0, 10) } }).select('kidId date'),
    WordGame.find({ kidId: { $in: ids }, date: today }).select('kidId status'),
    DailyWordClaim.find({ kidId: { $in: ids }, date: today, status: 'approved' }).select('kidId'),
    DailyLesson.find({ kidId: { $in: ids }, date: today, status: 'done' }).select('kidId'),
    KidPet.find({ kidId: { $in: ids } }),
    KidAlbum.find({ kidId: { $in: ids } }).select('kidId stickers'),
    PointTransaction.aggregate<{ _id: unknown; n: number }>([
      { $match: { kidId: { $in: ids }, amount: { $gt: 0 }, createdAt: { $gte: dayStart } } },
      { $group: { _id: '$kidId', n: { $sum: '$amount' } } },
    ]),
  ]);
  return kids.map((kid) => {
    const id = kid._id.toString();
    const mine = <T extends { kidId: unknown }>(list: T[]) => list.filter((x) => String(x.kidId) === id);
    const myTasks = tasks.filter((t) => String(t.assignedTo) === id);
    const doneTaskIds = new Set(mine(completions).map((c) => String(c.taskId)));
    const myClaims = mine(claims);
    const answered = (slot: string) => myClaims.some((c) => (c.slot ?? 'math') === slot && c.status !== 'open');
    const pet = pets.find((p) => String(p.kidId) === id);
    const album = albums.find((a) => String(a.kidId) === id);
    return {
      kidId: id,
      tasksDone: myTasks.filter((t) => doneTaskIds.has(t._id.toString())).length,
      tasksTotal: myTasks.length,
      challenges: {
        word: mine(words).some((w) => w.status !== 'open') || mine(wordClaims).length > 0,
        math: answered('math'),
        language: answered('language'),
        champion: answered('champion'),
        lesson: mine(lessons).length > 0,
      },
      riddleStreak: streaksFrom(new Set(mine(wonClaims).map((c) => c.date)), today).streak,
      coinsToday: coins.find((c) => String(c._id) === id)?.n ?? 0,
      stickers: album ? [...album.stickers.values()].filter((n) => n > 0).length : 0,
      ...(pet ? { pet: petPeek(pet) } : {}),
    };
  });
}

export async function familyWeek(kids: IUser[]): Promise<FamilyWeekKid[]> {
  if (!kids.length) return [];
  const today = todayString();
  const from = weekStartOf(today);
  const since = new Date(`${from}T00:00:00Z`);
  const ids = kids.map((k) => k._id);
  const [riddles, tasks, coins] = await Promise.all([
    riddleStatsFor(kids, from, today),
    TaskCompletion.aggregate<{ _id: unknown; n: number }>([
      { $match: { kidId: { $in: ids }, status: 'approved', reviewedAt: { $gte: since } } },
      { $group: { _id: '$kidId', n: { $sum: 1 } } },
    ]),
    PointTransaction.aggregate<{ _id: unknown; n: number }>([
      { $match: { kidId: { $in: ids }, amount: { $gt: 0 }, createdAt: { $gte: since } } },
      { $group: { _id: '$kidId', n: { $sum: '$amount' } } },
    ]),
  ]);
  return kids.map((kid) => {
    const id = kid._id.toString();
    return {
      kidId: id,
      riddles: riddles.find((r) => r.kidId === id)?.solved ?? 0,
      tasks: tasks.find((t) => String(t._id) === id)?.n ?? 0,
      coins: coins.find((c) => String(c._id) === id)?.n ?? 0,
    };
  });
}
