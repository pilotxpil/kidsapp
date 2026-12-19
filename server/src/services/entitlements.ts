import type { Response } from 'express';
import {
  limitsForPlan,
  PREMIUM_REQUIRED_CODE,
  type FamilyEntitlements,
  type FamilyPlan,
  type PlanLimits,
  type PremiumFeature,
} from '@kidsapp/shared';
import { Family, IFamily } from '../models/Family';
import { User } from '../models/User';
import { Reward } from '../models/Reward';
import { FamilyLearningPack } from '../models/FamilyLearningPack';
import { refreshPlayFamily } from './playBilling';

export function familyPlan(family: Pick<IFamily, 'plan'> | null | undefined): FamilyPlan {
  return family?.plan ?? 'free';
}

/**
 * How long an auto-renewing Play subscription stays premium past its stored expiry. Google renews at
 * the end of the period and we only learn the new expiry by re-reading it (loadFamily below, the
 * billing sweep), so without this a paying family would hit the paywall at every renewal.
 */
const PLAY_RENEWAL_GRACE_MS = 24 * 60 * 60 * 1000;

type PlanFields = Pick<IFamily, 'plan' | 'premiumUntil'> &
  Partial<Pick<IFamily, 'billingSource' | 'premiumWillRenew' | 'bonusPremiumUntil'>>;

/** Premium from referrals (services/referrals.ts), independent of the plan and of billing. */
function bonusActive(family: PlanFields, now: Date): boolean {
  return Boolean(family.bonusPremiumUntil && family.bonusPremiumUntil.getTime() > now.getTime());
}

export function isFamilyPremium(family: PlanFields | null | undefined, now = new Date()): boolean {
  if (!family) return false;
  if (family.plan === 'founder') return true;
  if (bonusActive(family, now)) return true;
  if (family.plan !== 'premium') return false;
  if (!family.premiumUntil) return true;
  const grace = family.billingSource === 'play' && family.premiumWillRenew ? PLAY_RENEWAL_GRACE_MS : 0;
  return family.premiumUntil.getTime() + grace > now.getTime();
}

/** At most one Google re-read per family per minute (per process), even when Google is failing. */
const PLAY_RECHECK_MS = 60_000;
const lastPlayRecheck = new Map<string, number>();

/** Loads a family, first re-reading its Play subscription from Google when the stored period has ended. */
async function loadFamily(familyId: string): Promise<IFamily | null> {
  const family = await Family.findById(familyId);
  const now = Date.now();
  const ended =
    family?.billingSource === 'play' &&
    family.plan === 'premium' &&
    Boolean(family.premiumUntil) &&
    family.premiumUntil!.getTime() <= now;
  if (!family || !ended || now - (lastPlayRecheck.get(familyId) ?? 0) < PLAY_RECHECK_MS) return family;
  lastPlayRecheck.set(familyId, now);
  try {
    await refreshPlayFamily(familyId);
  } catch (err) {
    console.error('playBilling refresh', familyId, err);
    return family;
  }
  return Family.findById(familyId);
}

export async function getFamilyLimits(familyId: string): Promise<{ isPremium: boolean; limits: PlanLimits }> {
  const isPremium = isFamilyPremium(await loadFamily(familyId));
  return { isPremium, limits: limitsForPlan(isPremium) };
}

export async function getFamilyEntitlements(familyId: string): Promise<FamilyEntitlements | null> {
  const family = await loadFamily(familyId);
  if (!family) return null;
  const isPremium = isFamilyPremium(family);
  const paid = family.plan === 'premium' && isFamilyPremium({ ...family.toObject(), bonusPremiumUntil: undefined });
  // Only referral days: the app shows them like a premium that does not renew.
  const bonusOnly = family.plan !== 'founder' && !paid && bonusActive(family, new Date());
  const [kids, activeRewards, customLearningPacks] = await Promise.all([
    User.countDocuments({ familyId, role: 'kid' }),
    Reward.countDocuments({ familyId, isActive: true }),
    FamilyLearningPack.countDocuments({ familyId }),
  ]);
  return {
    plan: familyPlan(family),
    isPremium,
    ...(bonusOnly
      ? { premiumUntil: family.bonusPremiumUntil!.toISOString(), willRenew: false }
      : {
          ...(family.plan === 'premium' && family.premiumUntil
            ? { premiumUntil: family.premiumUntil.toISOString() }
            : {}),
          ...(family.plan === 'premium' && family.premiumWillRenew !== undefined
            ? { willRenew: family.premiumWillRenew }
            : {}),
        }),
    limits: limitsForPlan(isPremium),
    usage: { kids, activeRewards, customLearningPacks },
  };
}

const UPGRADE_HINT = 'שדרגו ל-KidsQuest פרימיום כדי לפתוח את זה.';

/** HTTP 402 with a Hebrew message (old app builds show `error` as-is) and a machine code for the paywall. */
export function sendPremiumRequired(res: Response, feature: PremiumFeature, message: string) {
  return res.status(402).json({
    error: `${message} ${UPGRADE_HINT}`,
    code: PREMIUM_REQUIRED_CODE,
    feature,
  });
}

type BooleanLimit = {
  [K in keyof PlanLimits]: PlanLimits[K] extends boolean ? K : never;
}[keyof PlanLimits];

/** Express middleware: 402 unless the caller's family plan enables `flag`. */
export function requirePlanFlag(flag: BooleanLimit, feature: PremiumFeature, message: string) {
  return async (req: import('express').Request, res: Response, next: import('express').NextFunction) => {
    try {
      const { limits } = await getFamilyLimits(req.user!.familyId);
      if (!limits[flag]) return sendPremiumRequired(res, feature, message);
      next();
    } catch (err) {
      next(err);
    }
  };
}
