import { Expo, type ExpoPushMessage } from 'expo-server-sdk';
import type { PushNotificationData, PushNotificationType } from '@kidsapp/shared';
import { PushToken } from '../models/PushToken';
import { User } from '../models/User';

const expo = new Expo();

export interface PushPayload {
  title: string;
  body: string;
  data: PushNotificationData;
}

function fireAndForget(promise: Promise<unknown>): void {
  promise.catch((err) => console.error('[push]', err));
}

async function removeInvalidTokens(tokens: string[]): Promise<void> {
  if (tokens.length === 0) return;
  await PushToken.deleteMany({ token: { $in: tokens } });
}

async function sendToTokens(tokens: string[], payload: PushPayload): Promise<void> {
  const valid = tokens.filter((t) => Expo.isExpoPushToken(t));
  if (valid.length === 0) return;
  if (process.env.PUSH_DISABLED === 'true') {
    console.log(`[push:disabled] ${valid.length} device(s): ${payload.title}`);
    return;
  }

  const messages: ExpoPushMessage[] = valid.map((to) => ({
    to,
    sound: 'default',
    title: payload.title,
    body: payload.body,
    data: payload.data,
    channelId: 'default',
    priority: 'high',
  }));

  const stale: string[] = [];
  const chunks = expo.chunkPushNotifications(messages);
  let offset = 0;
  for (const chunk of chunks) {
    try {
      const ticketChunk = await expo.sendPushNotificationsAsync(chunk);
      ticketChunk.forEach((ticket, j) => {
        if (ticket.status === 'error') {
          const errCode = ticket.details?.error;
          if (errCode === 'DeviceNotRegistered') {
            stale.push(valid[offset + j]);
          } else {
            console.error('[push] ticket error', ticket.message, errCode);
          }
        }
      });
    } catch (err) {
      console.error('[push] send failed', err);
    }
    offset += chunk.length;
  }
  await removeInvalidTokens(stale);
}

async function tokensForUserIds(userIds: string[]): Promise<string[]> {
  if (userIds.length === 0) return [];
  const docs = await PushToken.find({ userId: { $in: userIds } }).select('token');
  const tokens = docs.map((d) => d.token);
  if (tokens.length === 0) {
    console.warn('[push] no tokens for users', userIds.join(','));
  }
  return tokens;
}

export async function notifyUsers(userIds: string[], payload: PushPayload): Promise<void> {
  const unique = [...new Set(userIds.map(String).filter(Boolean))];
  const tokens = await tokensForUserIds(unique);
  await sendToTokens(tokens, payload);
}

export async function notifyFamilyParents(
  familyId: string,
  payload: PushPayload,
  excludeUserId?: string
): Promise<void> {
  const parents = await User.find({ familyId, role: 'parent' }).select('_id');
  const ids = parents
    .map((p) => p._id.toString())
    .filter((id) => id !== excludeUserId);
  await notifyUsers(ids, payload);
}

/** Non-blocking helpers for route handlers. */
export function pushToUsers(userIds: string[], payload: PushPayload): void {
  fireAndForget(notifyUsers(userIds, payload));
}

export function pushToFamilyParents(
  familyId: string,
  payload: PushPayload,
  excludeUserId?: string
): void {
  fireAndForget(notifyFamilyParents(familyId, payload, excludeUserId));
}

export function pushTaskAssigned(kidIds: string[], taskTitle: string): void {
  pushToUsers(kidIds, {
    title: 'משימה חדשה! ⚔️',
    body: taskTitle,
    data: { type: 'task_assigned' satisfies PushNotificationType },
  });
}

export function pushTaskSubmitted(
  familyId: string,
  kidName: string,
  taskTitle: string,
  excludeUserId?: string
): void {
  pushToFamilyParents(
    familyId,
    {
      title: 'משימה ממתינה לאישור',
      body: `${kidName} סיים/ה: ${taskTitle}`,
      data: { type: 'task_submitted' satisfies PushNotificationType },
    },
    excludeUserId
  );
}

export function pushTaskReviewed(
  kidId: string,
  taskTitle: string,
  approved: boolean,
  points?: number,
  rejectNote?: string
): void {
  pushToUsers([kidId], {
    title: approved ? 'משימה אושרה! 🎉' : 'משימה לא אושרה',
    body: approved
      ? `${taskTitle} — קיבלת ${points ?? 0} נקודות`
      : rejectNote?.trim()
        ? `${taskTitle}: ${rejectNote.trim()}`
        : `${taskTitle} — נסו שוב`,
    data: {
      type: (approved ? 'task_approved' : 'task_rejected') satisfies PushNotificationType,
    },
  });
}

export function pushRewardRedeemed(
  familyId: string,
  kidName: string,
  rewardTitle: string,
  excludeUserId?: string
): void {
  pushToFamilyParents(
    familyId,
    {
      title: 'בקשת פרס ממתינה',
      body: `${kidName} ביקש/ה: ${rewardTitle}`,
      data: { type: 'reward_redeemed' satisfies PushNotificationType },
    },
    excludeUserId
  );
}

export function pushRewardReviewed(kidId: string, rewardTitle: string, approved: boolean): void {
  pushToUsers([kidId], {
    title: approved ? 'הפרס אושר! 🎁' : 'הפרס לא אושר',
    body: approved ? `קיבלת: ${rewardTitle}` : `${rewardTitle} — נסו פרס אחר`,
    data: {
      type: (approved ? 'reward_approved' : 'reward_rejected') satisfies PushNotificationType,
    },
  });
}

export function pushLearningAssigned(kidIds: string[], packTitle: string): void {
  pushToUsers(kidIds, {
    title: 'שיעור חדש מחכה לך 📚',
    body: packTitle,
    data: { type: 'learning_assigned' satisfies PushNotificationType },
  });
}

/** A kid finished every pack a parent assigned; the rest of the library at their level is now open. */
export function pushLearningAllDone(familyId: string, kidName: string): void {
  pushToFamilyParents(familyId, {
    title: `כל חבילות הלימוד שבחרתם ל${kidName} הושלמו 🎓`,
    body: 'פתחנו את שאר החבילות שמתאימות לכיתה. אפשר גם לבחור חבילות חדשות במסך הלימוד.',
    data: { type: 'learning_all_done' satisfies PushNotificationType },
  });
}

export async function notifyBonusAwarded(
  kidId: string,
  amount: number,
  reason: string
): Promise<void> {
  const note = reason.trim();
  const generic = !note || note === 'בונוס מההורה';
  await notifyUsers([kidId], {
    title: `+${amount} נקודות! ⭐`,
    body: generic
      ? `ההורים העניקו לך ${amount} נקודות סתם ככה. כנסו לראות!`
      : `${note} — קיבלת ${amount} נקודות`,
    data: {
      type: 'bonus_awarded' satisfies PushNotificationType,
      amount: String(amount),
    },
  });
}

export function pushBonusAwarded(kidId: string, amount: number, reason: string): void {
  fireAndForget(notifyBonusAwarded(kidId, amount, reason));
}

export function pushAvatarShopGift(kidId: string): void {
  pushToUsers([kidId], {
    title: 'מתנה מההורים! 🎁',
    body: 'נוב קלאסי מחכה לך בחינם — ובחנות יש אווטארים חדשים לקנייה',
    data: { type: 'avatar_shop_gift' satisfies PushNotificationType },
  });
}

export function pushDailyWordReviewed(kidId: string, approved: boolean, points?: number): void {
  pushToUsers([kidId], {
    title: approved ? 'המילה אושרה! 🎉' : 'עוד לא הפעם',
    body: approved
      ? `קיבלת ${points ?? 0} נקודות על המילה היומית`
      : 'אפשר ללמוד עוד ואז ההורים ישאלו שוב',
    data: {
      type: (approved ? 'daily_word_approved' : 'daily_word_rejected') satisfies PushNotificationType,
    },
  });
}
