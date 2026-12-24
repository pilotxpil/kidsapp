import React from 'react';
import { Image, Pressable, StyleSheet, View, type ImageSourcePropType, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { INK, MINT, WHITE } from '../../constants/themes';
import { ROW } from '../../lib/dir';
import { haptic } from '../../lib/haptics';
import { Coin, LockToy, ProgressBar, Row, Txt, formatNum, useRollingNumber } from '../ui';

/** The pet currency: a glossy violet star. */
export function SparkleIcon({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Path d="M20 3.5 L25 14.4 L36.6 15.8 L28 23.8 L30.3 35.4 L20 29.6 L9.7 35.4 L12 23.8 L3.4 15.8 L15 14.4 Z" fill="#A45BFF" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
      <Path d="M20 9 L23 16 L15.5 17.5 L10.5 17.2 L17 16.2 Z" fill="#E3CBFF" />
    </Svg>
  );
}

/** Sparkle wallet: same shape as the coin chip, so the two read as a pair. */
export function SparkleChip({ value }: { value: number }) {
  const shown = useRollingNumber(value);
  return (
    <View style={styles.chip}>
      <SparkleIcon size={22} />
      <Txt v="title" size={16} num>
        {formatNum(shown)}
      </Txt>
    </View>
  );
}

export function Price({ amount, sparkles, muted }: { amount: number; sparkles?: boolean; muted?: boolean }) {
  return (
    <Row gap={3} justify="center">
      {sparkles ? <SparkleIcon size={14} /> : <Coin size={13} />}
      <Txt v="tiny" num muted={muted}>
        {formatNum(amount)}
      </Txt>
    </Row>
  );
}
export function Meter({ value, color, icon, label }: { value: number; color: string; icon: string; label: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }} accessible accessibilityLabel={`${label} ${value}%`}>
      <Txt v="tiny" muted numberOfLines={1}>
        {icon} {label}
      </Txt>
      <ProgressBar value={value / 100} color={color} height={11} />
    </View>
  );
}

/** A picture tile: characters, places and gear all use it. */
export function PickTile({
  image,
  swatch,
  title,
  footer,
  selected,
  trying,
  locked,
  badge,
  width,
  imageHeight = 84,
  bg = WHITE,
  onPress,
}: {
  image?: ImageSourcePropType;
  swatch?: string;
  title: string;
  footer?: React.ReactNode;
  selected?: boolean;
  trying?: boolean;
  locked?: boolean;
  badge?: React.ReactNode;
  width: number | `${number}%`;
  imageHeight?: number;
  bg?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={() => {
        haptic.select();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ selected: !!selected }}
      style={({ pressed }) => [
        styles.tile,
        { width, backgroundColor: selected ? '#E6FAF1' : trying ? '#F3EAFF' : bg, borderColor: selected ? MINT : trying ? '#A45BFF' : INK },
        pressed ? { transform: [{ translateY: 2 }] } : null,
      ]}
    >
      {badge ? <View style={styles.badge}>{badge}</View> : null}
      <View style={{ height: imageHeight, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' }}>
        {swatch ? (
          <View style={{ width: imageHeight * 0.72, height: imageHeight * 0.72, borderRadius: 99, borderWidth: 2.5, borderColor: INK, backgroundColor: swatch }} />
        ) : image ? (
          <Image source={image} style={{ width: '100%', height: '100%', opacity: locked ? 0.55 : 1 }} resizeMode="contain" />
        ) : null}
        {locked ? (
          <View style={styles.lock}>
            <LockToy size={22} />
          </View>
        ) : null}
      </View>
      <Txt v="tiny" align="center" numberOfLines={1}>
        {title}
      </Txt>
      {footer}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: ROW,
    alignItems: 'center',
    gap: 5,
    backgroundColor: WHITE,
    borderWidth: 2.5,
    borderColor: INK,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    boxShadow: `0px 3px 0px ${INK}`,
  } as ViewStyle,
  tile: {
    borderRadius: 18,
    borderWidth: 2.5,
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 3,
    boxShadow: `0px 3px 0px ${INK}`,
  } as ViewStyle,
  badge: { position: 'absolute', top: -9, left: -6, zIndex: 2 },
  lock: { position: 'absolute', bottom: 0, left: 4 },
});
