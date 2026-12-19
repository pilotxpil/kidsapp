/**
 * Bring-a-family. A parent's share link carries their family's `referralCode` (`?ref=`), the app
 * keeps it with the other first-touch tags and sends it at signup, and the new family is stored
 * with `referral.status: 'pending'`. The first time one of its kids earns points (awardPoints), the
 * referral is settled: both families get REFERRAL_BONUS_DAYS of premium (`bonusPremiumUntil`) and a
 * push. Waiting for real use keeps empty signups from paying out; the sharing family is rewarded for
 * at most REFERRAL_MAX_REWARDS families (the new family still gets its month after that).
 */
import { Types } from 'mongoose';
import {
  REFERRAL_BONUS_DAYS,
  REFERRAL_MAX_REWARDS,
  type PushNotificationType,
  type ReferralInfo,
} from '@kidsapp/shared';
import { Family, type IFamily } from '../models/Family';
import { notifyFamilyParents } from './push';

/** No 0/O, 1/I/L: the code is read off a link, sometimes typed. */
const REFERRAL_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 7;
const DAY_MS = 24 * 3600_000;

function randomCode(): string {
  let s = '';
  for (let i = 0; i < CODE_LENGTH; i++) s += REFERRAL_ALPHABET[Math.floor(Math.random() * REFERRAL_ALPHABET.length)];
  return s;
}

/** The family's referral code, created on first use. */
export async function ensureReferralCode(familyId: string): Promise<string> {
  const family = await Family.findById(familyId).select('referralCode');
  if (!family) throw new Error('family not found');
  if (family.referralCode) return family.referralCode;
  for (let i = 0; i < 10; i++) {
    const code = randomCode();
    try {
      const updated = await Family.findOneAndUpdate(
        { _id: familyId, referralCode: { $exists: false } },
        { $set: { referralCode: code } },
        { new: true }
      ).select('referralCode');
      if (updated?.referralCode) return updated.referralCode;
      // Another request set it first.
      const again = await Family.findById(familyId).select('referralCode');
      if (again?.referralCode) return again.referralCode;
    } catch (err) {
      // Duplicate key: another family has this code, try a new one.
      if ((err as { code?: number }).code !== 11000) throw err;
    }
  }
  throw new Error('Failed to generate referral code');
}

/** The `referral` to store on a family created with `code`, or undefined for an unknown code. */
export async function referralForSignup(code: string | undefined): Promise<IFamily['referral'] | undefined> {
  if (!code) return undefined;
  const by = await Family.findOne({ referralCode: code }).select('_id');
  if (!by) return undefined;
  return { byFamilyId: by._id as Types.ObjectId, code, status: 'pending' };
}

export async function referralInfo(familyId: string): Promise<ReferralInfo> {
  const code = await ensureReferralCode(familyId);
  const [family, invited, rewarded] = await Promise.all([
    Family.findById(familyId).select('plan bonusPremiumUntil'),
    Family.countDocuments({ 'referral.byFamilyId': familyId }),
    Family.countDocuments({ 'referral.byFamilyId': familyId, 'referral.status': 'rewarded' }),
  ]);
  const bonus = family?.bonusPremiumUntil;
  return {
    code,
    invited,
    rewarded,
    ...(bonus && bonus.getTime() > Date.now() ? { bonusUntil: bonus.toISOString() } : {}),
    founder: family?.plan === 'founder',
  };
}

/** Adds the bonus days to a family's bonus premium, counting from today or from its current end. */
async function addBonusDays(familyId: Types.ObjectId | string): Promise<Date | null> {
  const family = await Family.findById(familyId).select('bonusPremiumUntil');
  if (!family) return null;
  const from = Math.max(Date.now(), family.bonusPremiumUntil?.getTime() ?? 0);
  const until = new Date(from + REFERRAL_BONUS_DAYS * DAY_MS);
  await Family.updateOne({ _id: familyId }, { $set: { bonusPremiumUntil: until } });
  return until;
}

function push(familyId: string, title: string, body: string): void {
  void notifyFamilyParents(familyId, {
    title,
    body,
    data: { type: 'referral_reward' satisfies PushNotificationType },
  }).catch((err) => console.error('referral push', err));
}

/** Families already known to have nothing pending, so awardPoints doesn't query for them again. */
const settled = new Set<string>();

/**
 * Called (fire-and-forget) whenever a kid earns points. Pays out the family's pending referral once:
 * the status flip is atomic, so two awards at once can't both pay.
 */
export async function settleReferral(familyId: string): Promise<void> {
  if (settled.has(familyId)) return;
  const family = await Family.findOneAndUpdate(
    { _id: familyId, 'referral.status': 'pending' },
    { $set: { 'referral.status': 'rewarded', 'referral.rewardedAt': new Date() } },
    { new: true }
  ).select('referral name');
  settled.add(familyId);
  if (!family?.referral) return;

  const days = String(REFERRAL_BONUS_DAYS);
  await addBonusDays(familyId);
  push(familyId, 'קיבלתם חודש פרימיום מתנה 🎁', `תודה שהצטרפתם דרך משפחה חברה. ${days} ימים של פרימיום כבר פעילים.`);

  const byId = family.referral.byFamilyId.toString();
  const by = await Family.findOneAndUpdate(
    { _id: byId, $or: [{ referralRewards: { $exists: false } }, { referralRewards: { $lt: REFERRAL_MAX_REWARDS } }] },
    { $inc: { referralRewards: 1 } },
    { new: true }
  ).select('plan');
  if (!by) return;
  await addBonusDays(byId);
  if (by.plan !== 'founder') {
    push(byId, 'משפחה שהזמנתם התחילה לשחק 🎉', `קיבלתם ${days} ימים של פרימיום מתנה. תודה ששיתפתם!`);
  }
}
