/**
 * Friday summary push for parents: each kid's week in one line (riddles, tasks, coins earned).
 * Families with no kid activity that week get nothing.
 */
import { User, type IUser } from '../models/User';
import { PointTransaction } from '../models/PointTransaction';
import { TaskCompletion } from '../models/TaskCompletion';
import { todayString } from '../utils/format';
import { notifyFamilyParents } from './push';
import { riddleStatsFor } from './riddleBoard';

const DAY = 86400000;

export interface WeeklySummary {
  familyId: string;
  title: string;
  body: string;
}

export async function buildWeeklySummaries(now = new Date()): Promise<WeeklySummary[]> {
  const since = new Date(now.getTime() - 7 * DAY);
  const from = since.toISOString().slice(0, 10);
  const today = todayString();
  const kids = await User.find({ role: 'kid' }).select('displayName avatar familyId');
  const byFamily = new Map<string, IUser[]>();
  for (const k of kids) byFamily.set(k.familyId.toString(), [...(byFamily.get(k.familyId.toString()) ?? []), k]);

  const out: WeeklySummary[] = [];
  for (const [familyId, family] of byFamily) {
    const ids = family.map((k) => k._id);
    const [riddles, tasks, coins] = await Promise.all([
      riddleStatsFor(family, from, today),
      TaskCompletion.aggregate<{ _id: unknown; n: number }>([
        { $match: { kidId: { $in: ids }, status: 'approved', reviewedAt: { $gte: since } } },
        { $group: { _id: '$kidId', n: { $sum: 1 } } },
      ]),
      PointTransaction.aggregate<{ _id: unknown; n: number }>([
        { $match: { kidId: { $in: ids }, amount: { $gt: 0 }, createdAt: { $gte: since } } },
        { $group: { _id: '$kidId', n: { $sum: '$amount' } } },
      ]),
    ]);
    const lines: string[] = [];
    for (const kid of family) {
      const id = kid._id.toString();
      const solved = riddles.find((r) => r.kidId === id)?.solved ?? 0;
      const done = tasks.find((t) => String(t._id) === id)?.n ?? 0;
      const earned = coins.find((c) => String(c._id) === id)?.n ?? 0;
      if (!solved && !done && !earned) continue;
      const parts = [
        solved ? `${solved} חידות` : null,
        done ? `${done} משימות` : null,
        earned ? `+${earned} מטבעות` : null,
      ].filter(Boolean);
      lines.push(`${kid.displayName}: ${parts.join(' · ')}`);
    }
    if (lines.length) out.push({ familyId, title: 'הסיכום השבועי 📊', body: lines.join('\n') });
  }
  return out;
}

let lastRunWeek = '';

/** Friday job; guarded so a restart on the same day does not send twice. */
export async function sendWeeklySummaries(): Promise<void> {
  const today = todayString();
  if (lastRunWeek === today) return;
  lastRunWeek = today;
  const summaries = await buildWeeklySummaries();
  console.log(`[cron] weekly summary for ${summaries.length} families`);
  for (const s of summaries) {
    try {
      await notifyFamilyParents(s.familyId, { title: s.title, body: s.body, data: { type: 'weekly_summary' } });
    } catch (err) {
      console.error('[cron] weekly summary failed for family', s.familyId, err);
    }
  }
}
