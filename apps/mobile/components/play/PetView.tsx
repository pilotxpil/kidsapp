import React, { useEffect } from 'react';
import { View } from 'react-native';
import Svg, { Ellipse, Path, Circle, G } from 'react-native-svg';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { PET_ITEM_BY_ID, type PetEquipped, type PetMood } from '@kidsapp/shared';
import { GOLD, INK } from '../../constants/themes';
import { Piko, Txt, type PikoMood } from '../ui';
import { PetItemShape } from './PetItems';

const MOOD_FACE: Record<PetMood, PikoMood> = { happy: 'happy', excited: 'cheer', hungry: 'think', sad: 'sleepy' };

/** Stage looks: size factor, body color, costume. */
const STAGE = [
  { scale: 0.62, color: '#FFE9A8' },
  { scale: 0.72, color: '#FFE27A' },
  { scale: 0.86, color: GOLD },
  { scale: 0.95, color: GOLD },
  { scale: 1, color: '#FFB020' },
];

function Egg({ size, cracked }: { size: number; cracked: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Ellipse cx={50} cy={58} rx={32} ry={38} fill={INK} />
      <Ellipse cx={50} cy={54} rx={31} ry={38} fill="#FFF6DE" stroke={INK} strokeWidth={4} />
      <Circle cx={38} cy={44} r={6} fill="#FFB3D9" />
      <Circle cx={60} cy={62} r={8} fill="#9BE2FF" />
      <Circle cx={58} cy={34} r={4} fill="#B8F2C2" />
      <Path d="M30 36 q4 -12 14 -16" stroke={WHITE_SOFT} strokeWidth={5} strokeLinecap="round" fill="none" />
      {cracked ? <Path d="M28 58 l8 -6 l6 7 l7 -8 l7 7 l7 -6 l8 6" stroke={INK} strokeWidth={3.2} strokeLinejoin="round" fill="none" /> : null}
    </Svg>
  );
}
const WHITE_SOFT = '#FFFFFF';

function Cape({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120" style={{ position: 'absolute' }}>
      <Path d="M36 58 Q20 96 30 112 Q60 100 90 112 Q100 96 84 58 Z" fill="#FF4D5E" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
      <Path d="M46 70 Q40 92 44 104" stroke="#FF8A95" strokeWidth={4} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

function Crown({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120" style={{ position: 'absolute', top: -size * 0.16 }}>
      <G>
        <Path d="M40 30 L44 10 L54 22 L60 6 L66 22 L76 10 L80 30 Z" fill="#FFD23F" stroke={INK} strokeWidth={3.5} strokeLinejoin="round" />
        <Circle cx={60} cy={20} r={3.5} fill="#FF4D5E" stroke={INK} strokeWidth={2} />
      </G>
    </Svg>
  );
}

/**
 * Piko the pet at its stage: an egg (0) that hatches into baby Piko (1), then a kid wearing the
 * world's costume (2), a caped hero (3) and a crowned legend (4). `bump` re-triggers a happy
 * jump (feeding, playing); hearts float when `hearts` changes.
 */
export function PetView({
  stage,
  mood,
  size = 110,
  bump = 0,
  hearts = 0,
  equipped,
}: {
  stage: number;
  mood: PetMood;
  size?: number;
  bump?: number;
  hearts?: number;
  /** Shop items Piko wears (not shown on the egg). */
  equipped?: PetEquipped;
}) {
  const look = STAGE[Math.max(0, Math.min(4, stage))]!;
  const bodyColor = (equipped?.color && PET_ITEM_BY_ID[equipped.color]?.color) || look.color;
  const hat = equipped?.hat;
  const acc = equipped?.acc;
  const jump = useSharedValue(0);
  const breathe = useSharedValue(1);
  const wobble = useSharedValue(0);

  useEffect(() => {
    breathe.value = withRepeat(
      withSequence(withTiming(1.04, { duration: 1300, easing: Easing.inOut(Easing.quad) }), withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.quad) })),
      -1,
      false,
      undefined,
      ReduceMotion.System
    );
    if (stage === 0) {
      wobble.value = withRepeat(
        withSequence(withTiming(-7, { duration: 160 }), withTiming(7, { duration: 160 }), withTiming(0, { duration: 160 }), withDelay(1800, withTiming(0, { duration: 10 }))),
        -1,
        false,
        undefined,
        ReduceMotion.System
      );
    } else {
      wobble.value = 0;
    }
  }, [stage, breathe, wobble]);

  useEffect(() => {
    if (!bump) return;
    jump.value = withSequence(withSpring(-22, { damping: 6, stiffness: 260 }), withSpring(0, { damping: 8 }));
  }, [bump, jump]);

  const body = useAnimatedStyle(() => ({
    transform: [{ translateY: jump.value }, { scale: breathe.value }, { rotate: `${wobble.value}deg` }],
  }));

  const inner = size * look.scale;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'flex-end' }}>
      <View style={{ position: 'absolute', bottom: 2, width: inner * 0.7, height: 10, borderRadius: 10, backgroundColor: 'rgba(36,21,71,0.18)' }} />
      <Animated.View style={[{ width: inner, height: inner, alignItems: 'center', justifyContent: 'center' }, body]}>
        {stage === 0 ? (
          <Egg size={inner} cracked={mood === 'excited'} />
        ) : (
          <>
            {stage >= 3 ? <Cape size={inner} /> : null}
            <Piko
              size={inner}
              mood={MOOD_FACE[mood]}
              color={bodyColor}
              outfit={hat || stage === 1 || stage === 4 ? 'none' : undefined}
            />
            {stage === 4 && !hat ? <Crown size={inner} /> : null}
            {hat || acc ? (
              // Same grid as Piko, with room above for tall hats.
              <Svg
                width={inner}
                height={(inner * 132) / 120}
                viewBox="0 -12 120 132"
                style={{ position: 'absolute', top: (-inner * 12) / 120, left: 0 }}
                pointerEvents="none"
              >
                {acc ? <PetItemShape id={acc} /> : null}
                {hat ? <PetItemShape id={hat} /> : null}
              </Svg>
            ) : null}
          </>
        )}
      </Animated.View>
      {hearts ? <Hearts key={hearts} size={size} /> : null}
    </View>
  );
}

/** A little burst of hearts floating up (feed / play feedback). */
function Hearts({ size }: { size: number }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', width: size, height: size }}>
      {[0, 1, 2, 3].map((i) => (
        <Heart key={i} index={i} size={size} />
      ))}
    </View>
  );
}

function Heart({ index, size }: { index: number; size: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(index * 120, withTiming(1, { duration: 1100, easing: Easing.out(Easing.quad) }));
  }, [t, index]);
  const style = useAnimatedStyle(() => ({
    opacity: t.value < 0.8 ? 1 : (1 - t.value) * 5,
    transform: [{ translateY: -t.value * size * 0.7 }, { translateX: (index - 1.5) * 16 + Math.sin(t.value * 6 + index) * 6 }, { scale: 0.6 + t.value * 0.6 }],
  }));
  return (
    <Animated.View style={[{ position: 'absolute', bottom: size * 0.35, left: size / 2 - 10 }, style]}>
      <Txt size={20}>{index % 2 ? '💛' : '💖'}</Txt>
    </Animated.View>
  );
}
