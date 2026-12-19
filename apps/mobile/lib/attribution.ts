import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import { ANDROID_PACKAGE, type SignupAttribution } from '@kidsapp/shared';

/**
 * Which campaign link brought this device: UTM tags from the first web URL, or the Google Play
 * install referrer on Android (Play passes the `referrer` of the store link it was opened with;
 * organic installs read `utm_source=google-play&utm_medium=organic`). The first touch is kept for
 * 30 days and sent with the parent signup, so /admin can split the funnel by channel.
 */

type Tags = Pick<SignupAttribution, 'source' | 'medium' | 'campaign' | 'ref'>;

const KEY = 'kidsapp_attribution';
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function parseTags(query: string): Tags | null {
  const params = new URLSearchParams(query.replace(/^[?#]/, ''));
  const pick = (k: string) => params.get(k)?.trim().slice(0, 60) || undefined;
  // `ref` is the sharing family's referral code (lib/share.ts); a link with only `ref` is a share.
  const ref = pick('ref')?.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) || undefined;
  const source = pick('utm_source') ?? (ref ? 'share' : undefined);
  if (!source) return null;
  return { source, medium: pick('utm_medium'), campaign: pick('utm_campaign'), ...(ref ? { ref } : {}) };
}

let started = false;

/** Call once at app start. Never throws; does nothing once a first touch is stored. */
export async function captureAttribution(): Promise<void> {
  if (started) return;
  started = true;
  try {
    if (await readAttribution()) return;
    let tags: Tags | null = null;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      tags = parseTags(window.location.search);
    } else if (Platform.OS === 'android') {
      tags = parseTags(await Application.getInstallReferrerAsync());
    }
    if (tags) await AsyncStorage.setItem(KEY, JSON.stringify({ ...tags, at: Date.now() }));
  } catch {
    // No referrer service (emulator, sideload) or storage trouble: signup works without it.
  }
}

/** The stored first touch, if it is fresh. */
export async function readAttribution(): Promise<Tags | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Tags & { at?: number };
    if (!v.source || !v.at || Date.now() - v.at > MAX_AGE_MS) return null;
    return { source: v.source, medium: v.medium, campaign: v.campaign, ...(v.ref ? { ref: v.ref } : {}) };
  } catch {
    return null;
  }
}

/**
 * The Play listing, carrying campaign tags into the install referrer (Play Console also reports
 * installs per utm_source / utm_campaign under User acquisition).
 */
export function playStoreUrl(tags?: Tags | null): string {
  const t = tags?.source ? tags : { source: 'website', medium: 'landing' };
  const referrer = [
    `utm_source=${encodeURIComponent(t.source!)}`,
    t.medium ? `utm_medium=${encodeURIComponent(t.medium)}` : '',
    t.campaign ? `utm_campaign=${encodeURIComponent(t.campaign)}` : '',
    t.ref ? `ref=${encodeURIComponent(t.ref)}` : '',
  ]
    .filter(Boolean)
    .join('&');
  return `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}&referrer=${encodeURIComponent(referrer)}`;
}
