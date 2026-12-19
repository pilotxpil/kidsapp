import { Linking, Platform, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { SITE_URL } from '@kidsapp/shared';
import { c } from './i18n';
import { haptic } from './haptics';
import { toast } from '../components/ui';

/**
 * "Tell other parents": the link goes to the landing page (Play button for Android, the web app for
 * iPhone) tagged utm_source=share, so /admin counts the families that came through a share.
 * `campaign` names where in the app it was shared from (profile, dashboard).
 */
export function shareLink(campaign: string, ref?: string): string {
  const r = ref ? `&ref=${encodeURIComponent(ref)}` : '';
  return `${SITE_URL}/?utm_source=share&utm_medium=app&utm_campaign=${encodeURIComponent(campaign)}${r}`;
}

/** With a referral code the message mentions the free month the friend's family gets. */
function shareMessage(campaign: string, ref?: string): string {
  return (ref ? c.share.messageGift : c.share.message).replace('{link}', shareLink(campaign, ref));
}

/** wa.me opens the WhatsApp app when it is installed (Android app link) and WhatsApp Web otherwise. */
export async function shareOnWhatsApp(campaign: string, ref?: string): Promise<void> {
  haptic.tap();
  try {
    await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(shareMessage(campaign, ref))}`);
  } catch {
    await shareElsewhere(campaign, ref);
  }
}

/** The system share sheet; on a browser without one, the message is copied instead. */
export async function shareElsewhere(campaign: string, ref?: string): Promise<void> {
  const message = shareMessage(campaign, ref);
  try {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && !navigator.share) throw new Error('no share sheet');
    await Share.share({ message });
  } catch (e) {
    // The person closed the browser's share sheet: nothing to do.
    if (e instanceof Error && e.name === 'AbortError') return;
    try {
      await Clipboard.setStringAsync(message);
      haptic.success();
      toast(c.share.copied);
    } catch {
      // Nothing else to try.
    }
  }
}
