/**
 * Gentle nudges, at most one per kid per day:
 * - 16:30: a kid who has not played today gets one push — Piko is hungry, the riddle streak is at
 *   risk, or today's riddle is waiting (in that order).
 * - 18:00: a parent who registered 1–7 days ago and still has no kid gets one reminder, once.
 */
import type { PushNotificationType } from '@kidsapp/shared';
import { User } from '../models/User';
import { Family } from '../models/Family';
import { PushToken } from '../models/PushToken';
import { PointTransaction } from '../models/PointTransaction';
import { DailyRiddleClaim } from '../models/DailyRiddleClaim';
import { KidPet } from '../models/KidPlay';
import { todayString } from '../utils/format';
import { notifyFamilyParents, notifyUsers } from './push';
import { streaksFrom } from './riddleBoard';

const HOUR = 3600_000;
const DAY = 24 * HOUR;

export interface KidNudge {
  kidId: string;
  title: string;
  body: string;
}

/** Who gets a nudge today, and which one. Exported for tests. */
export async function buildKidNudges(now = new Date()): Promise<KidNudge[]> {
  const kidIdsWithTokens = await PushToken.distinct('userId');
  const kids = await User.find({ _id: { $in: kidIdsWithTokens }, role: 'kid' }).select('_id displayName');
  const today = todayString();
  const dayStart = new Date(`${today}T00:00:00Z`);
  const out: KidNudge[] = [];
  for (const kid of kids) {
    const playedToday = await PointTransaction.exists({ kidId: kid._id, createdAt: { $gte: dayStart } });
    if (playedToday) continue;
    const pet = await KidPet.findOne({ kidId: kid._id });
    if (pet) {
      const hours = Math.max(0, (now.getTime() - pet.decayAt.getTime()) / HOUR);
      const fullness = pet.fullness - hours * (20 / 24);
      if (pet.xp >= 30 && fullness < 35) {
        out.push({ kidId: kid._id.toString(), title: `${pet.name} רעב! 🍎`, body: 'בואו לתת לו משהו טעים, ולפתור את החידה של היום.' });
        continue;
      }
    }
    const wonDays = new Set(
      (await DailyRiddleClaim.find({ kidId: kid._id, status: 'won', date: { $gte: new Date(now.getTime() - 60 * DAY).toISOString().slice(0, 10) } }).select('date')).map((c) => c.date)
    );
    const { streak } = streaksFrom(wonDays, today);
    if (streak >= 2 && !wonDays.has(today)) {
      out.push({ kidId: kid._id.toString(), title: 'הרצף שלך בסכנה 🔥', body: `עוד חידה אחת היום ושומרים על רצף של ${streak} ימים.` });
      continue;
    }
    out.push({ kidId: kid._id.toString(), title: 'חידת היום מחכה לך 🧩', body: 'וגם המילה הסודית. מי יפצח ראשון?' });
  }
  return out;
}

let lastKidRun = '';

export async function sendKidNudges(): Promise<void> {
  const today = todayString();
  if (lastKidRun === today) return;
  lastKidRun = today;
  const nudges = await buildKidNudges();
  console.log(`[cron] kid nudges: ${nudges.length}`);
  for (const n of nudges) {
    try {
      await notifyUsers([n.kidId], { title: n.title, body: n.body, data: { type: 'kid_daily_reminder' satisfies PushNotificationType } });
    } catch (err) {
      console.error('[cron] kid nudge failed', n.kidId, err);
    }
  }
}

let lastParentRun = '';

/** Families created 1–7 days ago with no kid yet, not reminded before. */
export async function sendFirstKidReminders(now = new Date()): Promise<void> {
  const today = todayString();
  if (lastParentRun === today) return;
  lastParentRun = today;
  const families = await Family.find({
    createdAt: { $gte: new Date(now.getTime() - 7 * DAY), $lte: new Date(now.getTime() - DAY) },
    kidReminderAt: { $exists: false },
  });
  let sent = 0;
  for (const family of families) {
    if (await User.exists({ familyId: family._id, role: 'kid' })) continue;
    try {
      await notifyFamilyParents(family._id.toString(), {
        title: 'עוד צעד קטן ו-KidsQuest מוכנה 🚀',
        body: 'הוסיפו את הילד הראשון ובחרו כמה משימות. זה לוקח שתי דקות.',
        data: { type: 'onboarding_reminder' satisfies PushNotificationType },
      });
      family.kidReminderAt = now;
      await family.save();
      sent++;
    } catch (err) {
      console.error('[cron] first-kid reminder failed', family._id.toString(), err);
    }
  }
  console.log(`[cron] first-kid reminders: ${sent}`);
}
