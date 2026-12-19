import type { Request } from 'express';
import { HEARD_FROM_OPTIONS, type HeardFrom } from '@kidsapp/shared';

export interface StoredAttribution {
  heardFrom?: HeardFrom;
  source?: string;
  medium?: string;
  campaign?: string;
  platform?: string;
}

/** Referral codes are 7 characters from REFERRAL_ALPHABET (services/referrals.ts). */
export function readReferralCode(req: Request): string | undefined {
  const raw = req.body?.attribution?.ref;
  if (typeof raw !== 'string') return undefined;
  const v = raw.trim().toUpperCase();
  return /^[A-Z0-9]{5,12}$/.test(v) ? v : undefined;
}

/** UTM values are free text from URLs: keep a short, plain slug so the admin table stays readable. */
function tag(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const v = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return v || undefined;
}

/**
 * Reads `attribution` from a signup body (shared `SignupAttribution`) and the caller's platform.
 * Unknown answers and junk are dropped; returns undefined when nothing is left.
 */
export function readAttribution(req: Request): StoredAttribution | undefined {
  const raw = req.body?.attribution;
  const a = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const heard = typeof a.heardFrom === 'string' ? a.heardFrom : '';
  const platformRaw = String(req.header('x-platform') || '').toLowerCase();
  const out: StoredAttribution = {
    heardFrom: (HEARD_FROM_OPTIONS as readonly string[]).includes(heard) ? (heard as HeardFrom) : undefined,
    source: tag(a.source),
    medium: tag(a.medium),
    campaign: tag(a.campaign),
    platform: ['android', 'ios', 'web'].includes(platformRaw) ? platformRaw : undefined,
  };
  for (const k of Object.keys(out) as (keyof StoredAttribution)[]) if (out[k] === undefined) delete out[k];
  return Object.keys(out).length ? out : undefined;
}
