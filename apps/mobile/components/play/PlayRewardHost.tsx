import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { PET_STAGES, type StickerDrop } from '@kidsapp/shared';
import { useAuth } from '../../lib/auth';
import { api } from '../../lib/api';
import { c } from '../../lib/i18n';
import { isCelebrationBusy, notifyHappyMoment, subscribeCelebrationBusy, subscribeWinExtras } from '../../lib/play-events';
import { RewardBurst } from '../kid/RewardBurst';
import { StickerReveal } from './StickerReveal';

type Item =
  | { kind: 'level'; level: number }
  | { kind: 'sticker'; drop: StickerDrop }
  | { kind: 'pet'; stage: number; name: string };

/**
 * Shows what a win brought, one moment at a time: the sticker reveal, then Piko growing.
 * Mounted once in the kid layout so any screen's win (home, sheets) can trigger it.
 */
export function PlayRewardHost() {
  const router = useRouter();
  const { user } = useAuth();
  const [queue, setQueue] = useState<Item[]>([]);
  const [busy, setBusy] = useState(isCelebrationBusy());

  useEffect(() => subscribeCelebrationBusy(() => setBusy(isCelebrationBusy())), []);

  useEffect(
    () =>
      subscribeWinExtras(async (extras) => {
        const items: Item[] = [];
        if (extras.levelUp != null) items.push({ kind: 'level', level: extras.levelUp });
        if (extras.sticker) items.push({ kind: 'sticker', drop: extras.sticker });
        if (extras.petGrewTo != null) {
          let name = 'פיקו';
          try {
            if (user?._id) name = (await api.getPet(user._id)).pet.name;
          } catch {
            // keep the default name
          }
          items.push({ kind: 'pet', stage: extras.petGrewTo, name });
        }
        if (items.length) setQueue((q) => [...q, ...items]);
      }),
    [user?._id]
  );

  const current = queue[0] ?? null;
  const next = () => setQueue((q) => q.slice(1));

  // The last celebration just closed: a good moment for KidPushPrompt.
  const hadItems = useRef(false);
  useEffect(() => {
    if (queue.length) hadItems.current = true;
    else if (hadItems.current) {
      hadItems.current = false;
      const t = setTimeout(notifyHappyMoment, 400);
      return () => clearTimeout(t);
    }
  }, [queue.length]);

  // Never on top of another celebration (badges); wait for it to close.
  if (!current || busy) return null;
  if (current.kind === 'level') {
    return (
      <RewardBurst
        visible
        title={`עלית לשלב ${current.level}!`}
        body="כל הכבוד! המשיכו לאסוף XP כדי לפתוח עוד הפתעות."
        mood="cheer"
        onClose={next}
      />
    );
  }
  if (current.kind === 'sticker') {
    return (
      <StickerReveal
        drop={current.drop}
        onClose={next}
        onAlbum={() => {
          next();
          router.push('/(kid)/album');
        }}
      />
    );
  }
  const stageName = PET_STAGES.find((s) => s.stage === current.stage)?.name ?? '';
  const hatched = current.stage === 1;
  return (
    <RewardBurst
      visible
      title={hatched ? c.play.petHatchTitle : c.play.petGrewTitle.replace('{name}', current.name)}
      body={(hatched ? c.play.petHatchBody : c.play.petGrewBody).replace('{name}', current.name).replace('{stage}', stageName)}
      mood="cheer"
      onClose={next}
    />
  );
}
