import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { STICKER_RARITY_LABELS, STICKER_GOLD_COUNT, STICKER_SETS, STICKER_VOLUMES, type StickerDrop } from '@kidsapp/shared';
import { GOLD, INK, WHITE } from '../../constants/themes';
import { c } from '../../lib/i18n';
import { haptic } from '../../lib/haptics';
import { playSfx } from '../../lib/sfx';
import { Confetti } from '../animations/Confetti';
import { Coin, Row, ToyButton, Txt } from '../ui';
import { RARITY_LOOK, Rays, StickerDisc } from './StickerArt';

const CARD_W = 240;
const CARD_H = 300;

/**
 * The sticker "pack opening": a face-down card wobbles, the kid taps (or waits), it flips with a
 * bounce and the sticker appears. Rare and epic stickers get light rays; epic adds confetti.
 */
export function StickerReveal({
  drop,
  onClose,
  onAlbum,
}: {
  drop: StickerDrop | null;
  onClose: () => void;
  onAlbum?: () => void;
}) {
  const [flipped, setFlipped] = useState(false);
  const flip = useSharedValue(0);
  const pop = useSharedValue(0);
  const wobble = useSharedValue(0);
  const banner = useSharedValue(0);
  const auto = useRef<ReturnType<typeof setTimeout> | null>(null);
  const look = drop ? RARITY_LOOK[drop.rarity] : RARITY_LOOK.common;
  const set = drop ? STICKER_SETS.find((s) => s.id === drop.setId) : undefined;

  useEffect(() => {
    if (!drop) return;
    setFlipped(false);
    flip.value = 0;
    banner.value = 0;
    pop.value = 0;
    pop.value = withSpring(1, { damping: 10, stiffness: 160 });
    wobble.value = withRepeat(
      withSequence(withTiming(-4, { duration: 140 }), withTiming(4, { duration: 140 }), withTiming(0, { duration: 140 }), withDelay(500, withTiming(0, { duration: 1 }))),
      -1
    );
    playSfx('whoosh', { volume: 0.6 });
    auto.current = setTimeout(() => reveal(), 2600);
    return () => {
      if (auto.current) clearTimeout(auto.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drop?.stickerId, drop?.count]);

  const done = () => setFlipped(true);

  const reveal = () => {
    if (!drop || flip.value > 0) return;
    if (auto.current) clearTimeout(auto.current);
    wobble.value = withTiming(0, { duration: 80 });
    flip.value = withTiming(1, { duration: 620, easing: Easing.out(Easing.back(1.4)) }, (fin) => {
      if (fin) runOnJS(done)();
    });
    if (drop.rarity === 'epic') {
      haptic.heavy();
      playSfx('cheer', { volume: 0.8 });
    } else if (drop.rarity === 'rare') {
      haptic.success();
      playSfx('gem', { volume: 0.8 });
    } else {
      haptic.press();
      playSfx('star2', { volume: 0.7 });
    }
    if (drop.setCompleted || drop.goldSparkles || drop.openedVolume) banner.value = withDelay(900, withSpring(1, { damping: 11 }));
  };

  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 0.5 + 0.5 * pop.value }, { rotate: `${wobble.value}deg` }],
    opacity: pop.value,
  }));
  const backStyle = useAnimatedStyle(() => ({
    transform: [{ perspective: 900 }, { rotateY: `${interpolate(flip.value, [0, 1], [0, 180])}deg` }],
    opacity: flip.value < 0.5 ? 1 : 0,
  }));
  const frontStyle = useAnimatedStyle(() => ({
    transform: [{ perspective: 900 }, { rotateY: `${interpolate(flip.value, [0, 1], [-180, 0])}deg` }],
    opacity: flip.value >= 0.5 ? 1 : 0,
  }));
  const bannerStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - banner.value) * 40 }, { scale: 0.8 + 0.2 * banner.value }],
    opacity: banner.value,
  }));

  if (!drop) return null;

  const opened = STICKER_VOLUMES.find((v) => v.volume === drop.openedVolume);
  const banners = [
    ...(drop.setCompleted ? [c.play.revealSet.replace('{title}', drop.setCompleted.title).replace('{n}', String(drop.setCompleted.bonus))] : []),
    ...(drop.goldSparkles ? [c.play.revealGold.replace('{n}', String(drop.goldSparkles))] : []),
    ...(opened ? [c.play.revealVolume.replace('{title}', opened.title)] : []),
  ];

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.backdrop}>
        <Confetti active={flipped && (drop.rarity === 'epic' || !!drop.setCompleted || !!drop.goldSparkles || !!drop.openedVolume)} count={60} />
        <Txt v="h1" color={WHITE} align="center" style={{ marginBottom: 30 }}>
          {flipped ? (drop.isNew ? c.play.revealGot : drop.name) : c.play.revealTap}
        </Txt>

        <Pressable onPress={reveal} accessibilityRole="button" accessibilityLabel={c.play.revealTap} style={{ outlineWidth: 0 }}>
          <Animated.View style={[{ width: CARD_W, height: CARD_H, alignItems: 'center', justifyContent: 'center' }, cardStyle]}>
            {flipped && drop.rarity !== 'common' ? <Rays size={CARD_W * 1.9} color={look.ring} /> : null}

            {/* Back of the card */}
            <Animated.View style={[styles.card, { backgroundColor: set?.color ?? '#7B61FF' }, backStyle]}>
              <View style={styles.backPattern}>
                {Array.from({ length: 9 }, (_, i) => (
                  <Txt key={i} size={26} style={{ opacity: 0.25 }}>
                    ✦
                  </Txt>
                ))}
              </View>
              <View style={styles.backBadge}>
                <Txt size={64} align="center" style={{ lineHeight: 74 }}>
                  ❓
                </Txt>
              </View>
              <Txt v="title" color={WHITE} align="center" style={{ marginTop: 14 }}>
                {set?.title ?? ''}
              </Txt>
            </Animated.View>

            {/* Front */}
            <Animated.View style={[styles.card, styles.front, { borderColor: INK, backgroundColor: look.bg }, frontStyle]}>
              {drop.isNew ? (
                <View style={[styles.ribbon, { backgroundColor: '#FF4D5E' }]}>
                  <Txt v="tiny" color={WHITE}>
                    {c.play.revealNew}
                  </Txt>
                </View>
              ) : null}
              <StickerDisc emoji={drop.emoji} rarity={drop.rarity} size={132} gold={drop.count >= STICKER_GOLD_COUNT} />
              <Txt v="h2" align="center" style={{ marginTop: 14 }}>
                {drop.name}
              </Txt>
              <View style={[styles.rarity, { backgroundColor: look.label }]}>
                <Txt v="tiny" color={look.text}>
                  {STICKER_RARITY_LABELS[drop.rarity]} · {set?.title}
                </Txt>
              </View>
            </Animated.View>
          </Animated.View>
        </Pressable>

        <View style={{ minHeight: 64, marginTop: 18, marginBottom: 12, gap: 8, alignItems: 'center', justifyContent: 'center' }}>
          {flipped && !drop.isNew && drop.duplicateCoins ? (
            <Row gap={6} style={styles.dup}>
              <Coin size={20} />
              <Txt v="strong">{c.play.revealDup.replace('{n}', String(drop.duplicateCoins))}</Txt>
            </Row>
          ) : null}
          {banners.length ? (
            <Animated.View style={[styles.setBanner, bannerStyle]}>
              {banners.map((text) => (
                <Txt key={text} v="title" color={INK} align="center">
                  {text}
                </Txt>
              ))}
            </Animated.View>
          ) : null}
        </View>

        {flipped ? (
          <View style={{ width: '100%', maxWidth: 320, gap: 10 }}>
            <ToyButton title={c.play.revealCta} variant="gold" full onPress={onClose} sound="coin" />
            {onAlbum ? <ToyButton title={c.play.revealAlbum} variant="secondary" full icon="star" onPress={onAlbum} /> : null}
          </View>
        ) : (
          <View style={{ height: 116 }} />
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(24,12,52,0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    position: 'absolute',
    width: CARD_W,
    height: CARD_H,
    borderRadius: 28,
    borderWidth: 3,
    borderColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
    backfaceVisibility: 'hidden',
    boxShadow: `0px 8px 0px ${INK}`,
    overflow: 'hidden',
  },
  front: { padding: 16 },
  backPattern: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-around',
    alignContent: 'space-around',
    padding: 10,
  },
  backBadge: {
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: WHITE,
    borderWidth: 3,
    borderColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ribbon: {
    position: 'absolute',
    top: 14,
    right: -30,
    paddingVertical: 4,
    width: 120,
    alignItems: 'center',
    transform: [{ rotate: '35deg' }],
    borderWidth: 2,
    borderColor: INK,
  },
  rarity: {
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: INK,
  },
  dup: {
    backgroundColor: '#FFF4CC',
    borderWidth: 2.5,
    borderColor: INK,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  setBanner: {
    backgroundColor: GOLD,
    borderWidth: 3,
    borderColor: INK,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 10,
    boxShadow: `0px 5px 0px ${INK}`,
  },
});
