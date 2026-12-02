import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { c } from '../../lib/i18n';
import { pushPermission, registerPushNotifications } from '../../lib/push';
import { subscribeHappyMoment } from '../../lib/play-events';
import { Piko, Sheet, ToyButton, Txt, toast } from '../ui';

const ASKED_KEY = 'kidsapp_kid_push_asked_at';
const ASK_EVERY_MS = 7 * 24 * 3600_000;

/**
 * Kids are not asked for notifications at login. After a happy moment (a sticker, a level,
 * Piko growing) Piko asks nicely, and only then the system dialog appears. At most once a week.
 */
export function KidPushPrompt() {
  const [open, setOpen] = useState(false);

  useEffect(
    () =>
      subscribeHappyMoment(async () => {
        const state = await pushPermission();
        if (state === 'granted') {
          void registerPushNotifications({ prompt: false });
          return;
        }
        if (state !== 'ask') return;
        const last = Number((await AsyncStorage.getItem(ASKED_KEY)) ?? 0);
        if (Date.now() - last < ASK_EVERY_MS) return;
        await AsyncStorage.setItem(ASKED_KEY, String(Date.now()));
        setOpen(true);
      }),
    []
  );

  const yes = async () => {
    setOpen(false);
    const token = await registerPushNotifications({ prompt: true });
    if (token) toast(c.play.pushDone);
  };

  return (
    <Sheet visible={open} onClose={() => setOpen(false)} title={c.play.pushTitle}>
      <View style={{ alignItems: 'center', gap: 10, paddingBottom: 6 }}>
        <Piko size={110} mood="wink" bob />
        <Txt v="body" align="center">
          {c.play.pushBody}
        </Txt>
        <ToyButton title={c.play.pushYes} variant="gold" full icon="bell" onPress={yes} />
        <ToyButton title={c.play.pushNo} variant="ghost" full onPress={() => setOpen(false)} sound={false} />
      </View>
    </Sheet>
  );
}
