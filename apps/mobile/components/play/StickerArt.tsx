import React, { useEffect } from 'react';
import { View, type ViewStyle } from 'react-native';
import Svg, { Path, Defs, RadialGradient, Stop, Circle } from 'react-native-svg';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import type { StickerRarity } from '@kidsapp/shared';
import { GOLD, INK, WHITE } from '../../constants/themes';
import { Txt } from '../ui';

/** Rarity look shared by the reveal, the album and the drop toasts. */
export const RARITY_LOOK: Record<StickerRarity, { ring: string; glow: string; bg: string; label: string; text: string }> = {
  common: { ring: '#C9C2E8', glow: 'rgba(201,194,232,0.0)', bg: '#FFFFFF', label: '#EDEAF8', text: INK },
  rare: { ring: '#38C6FF', glow: 'rgba(56,198,255,0.55)', bg: '#E9F8FF', label: '#38C6FF', text: WHITE },
  epic: { ring: '#FFB020', glow: 'rgba(255,176,32,0.65)', bg: '#FFF6DD', label: '#9B5CFF', text: WHITE },
};

/** Slowly turning light rays behind rare/epic stickers. */
export function Rays({ size, color, speed = 9000 }: { size: number; color: string; speed?: number }) {
  const spin = useSharedValue(0);
  useEffect(() => {
    spin.value = withRepeat(withTiming(360, { duration: speed, easing: Easing.linear }), -1, false, undefined, ReduceMotion.System);
  }, [spin, speed]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value}deg` }] }));
  const rays = Array.from({ length: 12 }, (_, i) => {
    const a = (i * 30 * Math.PI) / 180;
    const b = ((i * 30 + 12) * Math.PI) / 180;
    const r = 50;
    return `M50 50 L${50 + r * Math.cos(a)} ${50 + r * Math.sin(a)} L${50 + r * Math.cos(b)} ${50 + r * Math.sin(b)} Z`;
  });
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: size, height: size }, style]}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <RadialGradient id="fade" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color} stopOpacity={0.9} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        {rays.map((d, i) => (
          <Path key={i} d={d} fill="url(#fade)" />
        ))}
        <Circle cx={50} cy={50} r={18} fill={color} opacity={0.35} />
      </Svg>
    </Animated.View>
  );
}

/** A round sticker: emoji on a white disc with an ink outline and a rarity ring. */
export function StickerDisc({
  emoji,
  rarity,
  size = 64,
  owned = true,
  gold = false,
  style,
}: {
  emoji: string;
  rarity: StickerRarity;
  size?: number;
  owned?: boolean;
  /** Five copies collected: a gold disc with a star. */
  gold?: boolean;
  style?: ViewStyle;
}) {
  const look = RARITY_LOOK[rarity];
  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: !owned ? '#EFEDF7' : gold ? GOLD : look.bg,
          borderWidth: Math.max(2, size * 0.045),
          borderColor: owned ? INK : '#CFC9E6',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: owned ? `0px ${Math.round(size * 0.06)}px 0px ${INK}` : undefined,
        } as ViewStyle,
        style,
      ]}
    >
      {owned && (gold || rarity !== 'common') ? (
        <View
          style={{
            position: 'absolute',
            top: size * 0.05,
            left: size * 0.05,
            right: size * 0.05,
            bottom: size * 0.05,
            borderRadius: size,
            borderWidth: Math.max(2, size * 0.05),
            borderColor: gold ? '#FFF1B8' : look.ring,
          }}
        />
      ) : null}
      <Txt size={size * 0.5} align="center" style={{ lineHeight: size * 0.62, opacity: owned ? 1 : 0.18 }}>
        {owned ? emoji : '?'}
      </Txt>
      {owned && gold ? (
        <Txt size={size * 0.24} style={{ position: 'absolute', bottom: -size * 0.06, lineHeight: size * 0.3 }}>
          ⭐
        </Txt>
      ) : null}
    </View>
  );
}
