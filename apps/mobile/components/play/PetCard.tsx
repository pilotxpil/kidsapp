import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { KidPet, PetActionResult } from '@kidsapp/shared';
import { INK, WHITE } from '../../constants/themes';
import { api } from '../../lib/api';
import { c } from '../../lib/i18n';
import { playSfx } from '../../lib/sfx';
import { presentWinExtras } from '../../lib/play-events';
import { useTheme } from '../../lib/theme-context';
import { Coin, CountBadge, GiftBox, Pill, ProgressBar, Row, Sticker, ToyButton, Txt, toast } from '../ui';
import { Meter } from '../pet/PetBits';

function moodLine(pet: KidPet): string {
  const map = { hungry: c.play.petHungry, sad: c.play.petSad, happy: c.play.petHappy, excited: c.play.petExcited } as const;
  const emoji = { hungry: ' 🍎', sad: ' 🥺', happy: ' 😊', excited: ' 🤩' } as const;
  return map[pet.mood].replace('{name}', pet.name) + emoji[pet.mood];
}

/** Home card under the live 3D pet: its level, two meters, feeding and the way into its world. */
export function PetCard({
  kidId,
  pet,
  points,
  onChange,
  onFed,
  onEnter,
}: {
  kidId: string;
  pet: KidPet;
  points: number;
  onChange: (pet: KidPet, result?: PetActionResult) => void;
  /** The pet above catches the food. */
  onFed: () => void;
  onEnter: () => void;
}) {
  const { world } = useTheme();
  const [busy, setBusy] = useState(false);
  const w = pet.world;

  const feed = async () => {
    if (busy) return;
    if (points < pet.feedCost) {
      toast(c.pet.feedNeed.replace('{n}', String(pet.feedCost)), 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await api.feedPet(kidId);
      onChange(res.pet, res);
      onFed();
      playSfx('coin');
      if (res.grewTo != null) presentWinExtras({ petGrewTo: res.grewTo });
    } catch (err) {
      playSfx('error');
      toast(err instanceof Error ? err.message : 'משהו השתבש', 'error');
    } finally {
      setBusy(false);
    }
  };

  const full = pet.feedsLeftToday === 0;
  return (
    <Sticker color={world.accentSoft} pad={14}>
      <View style={{ gap: 8 }}>
        <Row justify="between" gap={8}>
          <Row gap={6} style={{ flexShrink: 1 }}>
            <Txt v="h2" numberOfLines={1} style={{ flexShrink: 1 }}>
              {pet.name}
            </Txt>
            <Pill label={c.pet.level.replace('{n}', String(w.level))} bg={WHITE} color={INK} />
          </Row>
          <Txt v="caption" numberOfLines={1} style={{ flexShrink: 1 }}>
            {moodLine(pet)}
          </Txt>
        </Row>
        <ProgressBar value={w.levelXp / w.levelNeed} color="#A45BFF" height={13} />
        <Row gap={12}>
          <Meter label={c.play.petFullness} value={pet.fullness} color="#FF9F1C" icon="🍎" />
          <Meter label={c.play.petJoy} value={pet.joy} color="#FF6FB5" icon="💖" />
        </Row>
        <Row gap={8} style={{ marginTop: 4 }}>
          <ToyButton
            title={full ? c.play.petFull : c.play.petFeed}
            variant="secondary"
            size="md"
            lead={full ? undefined : <Coin size={16} />}
            trail={full ? undefined : <Txt v="caption" num>{pet.feedCost}</Txt>}
            loading={busy}
            disabled={full}
            onPress={feed}
            sound={false}
            style={{ alignSelf: 'center' }}
          />
          <View style={{ flex: 1 }}>
            <ToyButton title={c.pet.enter.replace('{name}', pet.name)} variant="gold" size="md" full icon="forward" onPress={onEnter} sound="star3" />
            {w.giftsWaiting > 0 ? (
              <View pointerEvents="none" style={styles.gift}>
                <GiftBox size={30} color="#A45BFF" />
                <View style={{ marginLeft: -10, marginTop: -4 }}>
                  <CountBadge n={w.giftsWaiting} />
                </View>
              </View>
            ) : null}
          </View>
        </Row>
      </View>
    </Sticker>
  );
}

const styles = StyleSheet.create({
  gift: { position: 'absolute', top: -20, left: -4, flexDirection: 'row' },
});
