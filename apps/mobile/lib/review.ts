/**
 * Ask parents to rate the app in Google Play (in-app review sheet), at a good moment:
 * after approving a kid's task or prize, once the app has been in use for a few days.
 * Kids are never asked. Play itself also limits how often the sheet can appear.
 */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as StoreReview from 'expo-store-review';

const FIRST_OPEN = 'kidsapp_first_open_at';
const GOOD_MOMENTS = 'kidsapp_review_good_moments';
const ASKED_AT = 'kidsapp_review_asked_at';
const DAY = 24 * 3600_000;

export async function markFirstOpen(): Promise<void> {
  try {
    if (!(await AsyncStorage.getItem(FIRST_OPEN))) await AsyncStorage.setItem(FIRST_OPEN, String(Date.now()));
  } catch {
    // not important
  }
}

/** Count a good moment; on the 3rd one (app used ≥3 days, not asked in 60 days) show the review sheet. */
export async function maybeAskForReview(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const now = Date.now();
    const moments = Number((await AsyncStorage.getItem(GOOD_MOMENTS)) ?? 0) + 1;
    await AsyncStorage.setItem(GOOD_MOMENTS, String(moments));
    const first = Number((await AsyncStorage.getItem(FIRST_OPEN)) ?? now);
    const asked = Number((await AsyncStorage.getItem(ASKED_AT)) ?? 0);
    if (moments < 3 || now - first < 3 * DAY || now - asked < 60 * DAY) return;
    if (!(await StoreReview.isAvailableAsync()) || !(await StoreReview.hasAction())) return;
    await AsyncStorage.multiSet([
      [ASKED_AT, String(now)],
      [GOOD_MOMENTS, '0'],
    ]);
    setTimeout(() => void StoreReview.requestReview().catch(() => {}), 1200);
  } catch {
    // never let a review prompt break the screen
  }
}
