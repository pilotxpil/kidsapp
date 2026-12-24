import React, { useEffect } from 'react';
import { Image, Modal, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { PET_ITEM_BY_ID, type PetGift, type PetItemDef } from '@kidsapp/shared';
import { INK, WHITE } from '../../constants/themes';
import { ROW } from '../../lib/dir';
import { haptic } from '../../lib/haptics';
import { c } from '../../lib/i18n';
import { PET_ITEM_IMAGE } from '../../lib/pet-images';
import { playSfx } from '../../lib/sfx';
import { Confetti } from '../animations/Confetti';
import { GiftBox, ToyButton, Txt } from '../ui';
import { SparkleIcon } from './PetBits';

/** What was inside the level gifts: the sparkles together, and every surprise on its own. */
export function LevelGifts({ gifts, onWear, onClose }: { gifts: PetGift[] | null; onWear: (item: PetItemDef) => void; onClose: () => void }) {
  useEffect(() => {
    if (!gifts) return;
    playSfx('cheer', { volume: 0.8 });
    haptic.success();
  }, [gifts]);
  if (!gifts) return null;
  const sparkles = gifts.reduce((n, g) => n + g.sparkles, 0);
  const items = gifts.flatMap((g) => (g.itemId && PET_ITEM_BY_ID[g.itemId] ? [PET_ITEM_BY_ID[g.itemId]!] : []));
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.backdrop}>
        <Confetti active count={50} />
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <Animated.View entering={ZoomIn.springify().damping(12)} style={styles.card}>
            <View style={{ alignSelf: 'center' }}>
              <GiftBox size={76} color="#A45BFF" />
            </View>
            <Txt v="display" align="center">
              {c.pet.giftsTitle}
            </Txt>
            <View style={styles.sum}>
              <SparkleIcon size={34} />
              <Txt v="display" num>
                +{sparkles}
              </Txt>
            </View>
            {items.map((item, i) => (
              <Animated.View key={item.id} entering={ZoomIn.delay(250 + i * 180)} style={styles.item}>
                {item.color ? (
                  <View style={{ width: 54, height: 54, borderRadius: 27, borderWidth: 2.5, borderColor: INK, backgroundColor: item.color }} />
                ) : (
                  <Image source={PET_ITEM_IMAGE[item.id]} style={{ width: 62, height: 62 }} resizeMode="contain" />
                )}
                <View style={{ flex: 1 }}>
                  <Txt v="tiny" muted>
                    {c.pet.giftsNew}
                  </Txt>
                  <Txt v="title">{item.name}</Txt>
                </View>
                <ToyButton size="sm" variant="primary" title={c.play.shopWear} onPress={() => onWear(item)} />
              </Animated.View>
            ))}
            <ToyButton title={c.play.revealCta} variant="gold" full onPress={onClose} sound="gem" />
          </Animated.View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(36,21,71,0.6)' },
  scroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 380, backgroundColor: WHITE, borderRadius: 30, borderWidth: 3, borderColor: INK, padding: 20, gap: 12, boxShadow: `0px 7px 0px ${INK}` } as ViewStyle,
  sum: { flexDirection: ROW, alignSelf: 'center', alignItems: 'center', gap: 8, backgroundColor: '#F3EAFF', borderRadius: 999, borderWidth: 2.5, borderColor: INK, paddingHorizontal: 18, paddingVertical: 4 },
  item: { flexDirection: ROW, alignItems: 'center', gap: 10, borderWidth: 2.5, borderColor: INK, borderRadius: 18, padding: 8, backgroundColor: '#FFF9E6' },
});
