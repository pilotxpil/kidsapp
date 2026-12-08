/**
 * Growth and health numbers for the admin page (GET /admin/api/metrics).
 *
 * "Kid activity" is any PointTransaction (task, learning, daily gift, riddle, word, shop…): every
 * way a kid plays writes one. Weeks start on Sunday 00:00 UTC, like the rest of the server's days.
 * Funnel per weekly signup cohort: registered → added a kid → a kid played → a task was approved →
 * still active in days 7–13 after signup (only for cohorts at least 14 days old) → paying now.
 */
import mongoose from 'mongoose';
import { Family } from '../models/Family';
import { User } from '../models/User';
import { PointTransaction } from '../models/PointTransaction';
import { TaskCompletion } from '../models/TaskCompletion';
import { backupOverview } from './backup';

const DAY = 24 * 60 * 60 * 1000;
const WEEKS = 8;

function weekStart(d: Date): Date {
  const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  return new Date(t - new Date(t).getUTCDay() * DAY);
}

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export interface CohortRow {
  week: string;
  registered: number;
  addedKid: number;
  kidPlayed: number;
  taskApproved: number;
  /** Families old enough (14+ days) to judge week-2 activity, and how many of them were active. */
  week2Eligible: number;
  week2Active: number;
  paying: number;
}

export async function collectMetrics() {
  const now = new Date();
  const thisWeek = weekStart(now);
  const since = new Date(thisWeek.getTime() - (WEEKS - 1) * 7 * DAY);
  const d7 = new Date(now.getTime() - 7 * DAY);
  const d30 = new Date(now.getTime() - 30 * DAY);
  const d1 = new Date(now.getTime() - DAY);

  const [plans, families, newFamilies7, newFamilies30, kids, parents, payingNow, activeKids7, activeFamilies7, activeKids1, weeklyRaw] =
    await Promise.all([
      Family.aggregate<{ _id: string | null; n: number }>([{ $group: { _id: '$plan', n: { $sum: 1 } } }]),
      Family.countDocuments(),
      Family.countDocuments({ createdAt: { $gte: d7 } }),
      Family.countDocuments({ createdAt: { $gte: d30 } }),
      User.countDocuments({ role: 'kid' }),
      User.countDocuments({ role: 'parent' }),
      Family.countDocuments({ billingSource: 'play', premiumUntil: { $gt: now } }),
      PointTransaction.distinct('kidId', { createdAt: { $gte: d7 } }),
      PointTransaction.distinct('familyId', { createdAt: { $gte: d7 } }),
      PointTransaction.distinct('kidId', { createdAt: { $gte: d1 } }),
      PointTransaction.aggregate<{ _id: Date; kids: number }>([
        { $match: { createdAt: { $gte: since } } },
        {
          $group: {
            _id: { week: { $dateTrunc: { date: '$createdAt', unit: 'week', startOfWeek: 'sunday', timezone: 'UTC' } }, kid: '$kidId' },
          },
        },
        { $group: { _id: '$_id.week', kids: { $sum: 1 } } },
      ]),
    ]);

  // Signup cohorts.
  const cohortFamilies = await Family.find({ createdAt: { $gte: since } }, { createdAt: 1, billingSource: 1, premiumUntil: 1 }).lean();
  const ids = cohortFamilies.map((f) => f._id);
  const [kidsByFamily, activityByFamily, approvedFamilies] = await Promise.all([
    User.aggregate<{ _id: mongoose.Types.ObjectId }>([
      { $match: { role: 'kid', familyId: { $in: ids } } },
      { $group: { _id: '$familyId' } },
    ]),
    PointTransaction.aggregate<{ _id: mongoose.Types.ObjectId; days: string[] }>([
      { $match: { familyId: { $in: ids } } },
      { $group: { _id: '$familyId', days: { $addToSet: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } } } } },
    ]),
    TaskCompletion.distinct('familyId', { familyId: { $in: ids }, status: 'approved' }),
  ]);
  const withKid = new Set(kidsByFamily.map((r) => String(r._id)));
  const daysBy = new Map(activityByFamily.map((r) => [String(r._id), r.days]));
  const approved = new Set(approvedFamilies.map((id) => String(id)));

  const cohorts = new Map<string, CohortRow>();
  for (let i = 0; i < WEEKS; i++) {
    const week = dayKey(new Date(since.getTime() + i * 7 * DAY));
    cohorts.set(week, { week, registered: 0, addedKid: 0, kidPlayed: 0, taskApproved: 0, week2Eligible: 0, week2Active: 0, paying: 0 });
  }
  for (const f of cohortFamilies) {
    const row = cohorts.get(dayKey(weekStart(f.createdAt)));
    if (!row) continue;
    const id = String(f._id);
    const days = daysBy.get(id) ?? [];
    row.registered += 1;
    if (withKid.has(id)) row.addedKid += 1;
    if (days.length) row.kidPlayed += 1;
    if (approved.has(id)) row.taskApproved += 1;
    if (f.billingSource === 'play' && f.premiumUntil && f.premiumUntil > now) row.paying += 1;
    if (now.getTime() - f.createdAt.getTime() >= 14 * DAY) {
      row.week2Eligible += 1;
      const from = dayKey(new Date(f.createdAt.getTime() + 7 * DAY));
      const to = dayKey(new Date(f.createdAt.getTime() + 14 * DAY));
      if (days.some((d) => d >= from && d < to)) row.week2Active += 1;
    }
  }

  const weeklyByKey = new Map(weeklyRaw.map((r) => [dayKey(new Date(r._id)), r.kids]));
  const weeklyActiveKids = [...cohorts.keys()].map((week) => ({ week, kids: weeklyByKey.get(week) ?? 0 }));

  const mem = process.memoryUsage();
  return {
    generatedAt: now.toISOString(),
    overview: {
      families,
      newFamilies7,
      newFamilies30,
      plans: Object.fromEntries(plans.map((p) => [p._id ?? 'none', p.n])),
      payingNow,
      kids,
      parents,
      activeKids1: activeKids1.length,
      activeKids7: activeKids7.length,
      activeFamilies7: activeFamilies7.length,
    },
    cohorts: [...cohorts.values()].reverse(),
    weeklyActiveKids: weeklyActiveKids.reverse(),
    health: {
      uptimeSec: Math.round(process.uptime()),
      rssMb: Math.round(mem.rss / 1e6),
      node: process.version,
      storeVersionAndroid: process.env.STORE_VERSION_ANDROID || null,
      backup: backupOverview(),
    },
  };
}
