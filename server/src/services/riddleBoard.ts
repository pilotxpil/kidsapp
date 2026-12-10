/** This week's riddle scores per kid in a family, and each kid's riddle streak. */
import type { RiddleBoard, RiddleBoardKid } from '@kidsapp/shared';
import { User, type IUser } from '../models/User';
import { DailyRiddleClaim } from '../models/DailyRiddleClaim';
import { todayString } from '../utils/format';

const DAY = 86400000;

export function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}

/** Sunday of the week that contains `date` (UTC). */
export function weekStartOf(date: string): string {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDays(date, -dow);
}

/** Current streak (must reach today or yesterday) and the best streak ever, from won-days. */
export function streaksFrom(wonDays: Set<string>, today: string): { streak: number; bestStreak: number } {
  const days = [...wonDays].sort();
  let best = 0;
  let run = 0;
  let prev = '';
  for (const d of days) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  let streak = 0;
  let cursor = wonDays.has(today) ? today : addDays(today, -1);
  while (wonDays.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return { streak, bestStreak: best };
}

export async function riddleStatsFor(kids: IUser[], from: string, today = todayString()): Promise<RiddleBoardKid[]> {
  if (!kids.length) return [];
  const won = await DailyRiddleClaim.find({ kidId: { $in: kids.map((k) => k._id) }, status: 'won' }).select('kidId date slot');
  return kids
    .map((kid) => {
      const mine = won.filter((c) => c.kidId.toString() === kid._id.toString());
      const week = mine.filter((c) => c.date >= from && c.date <= today);
      const { streak, bestStreak } = streaksFrom(new Set(mine.map((c) => c.date)), today);
      return {
        kidId: kid._id.toString(),
        displayName: kid.displayName,
        avatar: kid.avatar || '🎮',
        solved: week.length,
        champions: week.filter((c) => c.slot === 'champion').length,
        streak,
        bestStreak,
      };
    })
    .sort((a, b) => b.solved - a.solved || b.streak - a.streak || a.displayName.localeCompare(b.displayName));
}

export async function getRiddleBoard(familyId: string): Promise<RiddleBoard> {
  const today = todayString();
  const weekStart = weekStartOf(today);
  const kids = await User.find({ familyId, role: 'kid' }).select('displayName avatar');
  return { weekStart, kids: await riddleStatsFor(kids, weekStart, today) };
}
