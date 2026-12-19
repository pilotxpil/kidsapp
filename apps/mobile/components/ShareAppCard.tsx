import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ReferralInfo } from '@kidsapp/shared';
import { api } from '../lib/api';
import { c } from '../lib/i18n';
import { shareElsewhere, shareOnWhatsApp } from '../lib/share';
import { useTheme } from '../lib/theme-context';
import { Icon, Piko, Row, Sticker, ToyButton, Txt } from './ui';

const HIDDEN_UNTIL = 'kidsapp_share_card_hidden_until';
const FIRST_OPEN = 'kidsapp_first_open_at'; // written by lib/review.ts markFirstOpen()
const DAY = 24 * 3600_000;

/** One fetch per app session; the counts only change when another family starts playing. */
let referralCache: ReferralInfo | null = null;

function useReferral(): ReferralInfo | null {
  const [info, setInfo] = useState<ReferralInfo | null>(referralCache);
  useEffect(() => {
    let alive = true;
    api
      .getReferral()
      .then((r) => {
        referralCache = r;
        if (alive) setInfo(r);
      })
      .catch(() => {
        // Older server or offline: the card still shares, without the gift.
      });
    return () => {
      alive = false;
    };
  }, []);
  return info;
}

/**
 * "Know parents this would help?": WhatsApp first (that is where Israeli parents talk), then the
 * system share sheet. `campaign` tags the link so /admin shows which spot brought families.
 */
export function ShareAppCard({ campaign, onDismiss }: { campaign: string; onDismiss?: () => void }) {
  const { world } = useTheme();
  const referral = useReferral();
  const ref = referral?.code;
  const title = !ref ? c.share.title : referral.founder ? c.share.title : c.share.giftTitle;
  const body = !ref ? c.share.body : referral.founder ? c.share.founderBody : c.share.giftBody;
  const stats =
    referral && !referral.founder && referral.invited > 0
      ? c.share.stats.replace('{invited}', String(referral.invited)).replace('{months}', String(referral.rewarded))
      : '';
  const bonus = referral?.bonusUntil
    ? c.share.bonusUntil.replace('{date}', new Date(referral.bonusUntil).toLocaleDateString('he-IL'))
    : '';
  const shared = () => {
    // After a share the dashboard nudge rests for two months (the profile card stays).
    void AsyncStorage.setItem(HIDDEN_UNTIL, String(Date.now() + 60 * DAY)).catch(() => {});
  };
  return (
    <Sticker tone="calm" pad={16}>
      <View style={{ gap: 12 }}>
        <Row gap={12} align="flex-start">
          <Piko size={48} mood="wink" />
          <View style={{ flex: 1, gap: 2 }}>
            <Txt v="title">{title}</Txt>
            <Txt v="caption" muted>
              {body}
            </Txt>
            {stats ? (
              <Txt v="caption" color={world.accentDark}>
                {stats}
              </Txt>
            ) : null}
            {bonus ? (
              <Txt v="caption" color={world.accentDark}>
                {bonus}
              </Txt>
            ) : null}
          </View>
        </Row>
        <Row gap={10} wrap>
          <ToyButton
            title={c.share.whatsapp}
            variant="success"
            size="md"
            icon="share"
            style={{ flexGrow: 1 }}
            onPress={() => {
              shared();
              void shareOnWhatsApp(campaign, ref);
            }}
          />
          <ToyButton
            title={c.share.more}
            variant="secondary"
            size="md"
            style={{ flexGrow: 1 }}
            onPress={() => {
              shared();
              void shareElsewhere(campaign, ref);
            }}
          />
        </Row>
        {onDismiss ? (
          <Pressable onPress={onDismiss} accessibilityRole="button" hitSlop={8} style={{ alignSelf: 'center' }}>
            <Row gap={4}>
              <Icon name="x" size={14} color={world.accentDark} />
              <Txt v="caption" color={world.accentDark}>
                {c.share.later}
              </Txt>
            </Row>
          </Pressable>
        ) : null}
      </View>
    </Sticker>
  );
}

/**
 * Whether the dashboard shows the share card: the app has been in use for 3+ days, the family was
 * active this week (`activeThisWeek`), and it was not dismissed (30 days) or used (60 days) lately.
 */
export function useShareNudge(activeThisWeek: boolean) {
  const [ready, setReady] = useState(false);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const [[, until], [, first]] = await AsyncStorage.multiGet([HIDDEN_UNTIL, FIRST_OPEN]);
        const now = Date.now();
        const oldEnough = !!first && now - Number(first) >= 3 * DAY;
        if (alive) setHidden(!oldEnough || Number(until ?? 0) > now);
      } catch {
        if (alive) setHidden(true);
      } finally {
        if (alive) setReady(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const dismiss = useCallback(() => {
    setHidden(true);
    void AsyncStorage.setItem(HIDDEN_UNTIL, String(Date.now() + 30 * DAY)).catch(() => {});
  }, []);

  return { show: ready && !hidden && activeThisWeek, dismiss };
}
