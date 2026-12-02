import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { INK, WHITE } from '../../constants/themes';
import { useTheme } from '../../lib/theme-context';
import { speak, useReadAloud } from '../../lib/read-aloud';
import { Icon } from '../ui';

/** Speaker button that reads `text` aloud. Renders nothing unless read-aloud is on for this kid. */
export function SpeakButton({ text, size = 40 }: { text: string; size?: number }) {
  const enabled = useReadAloud();
  const { world } = useTheme();
  const [speaking, setSpeaking] = useState(false);
  const stopRef = useRef<(() => void) | null>(null);
  const pulse = useSharedValue(1);

  useEffect(() => {
    pulse.value = speaking ? withRepeat(withSequence(withTiming(1.12, { duration: 350 }), withTiming(1, { duration: 350 })), -1) : withTiming(1);
  }, [speaking, pulse]);
  useEffect(() => () => stopRef.current?.(), []);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));

  if (!enabled || !text.trim()) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={speaking ? 'עצירת ההקראה' : 'הקראה בקול'}
      hitSlop={8}
      onPress={() => {
        if (speaking) {
          stopRef.current?.();
          return;
        }
        setSpeaking(true);
        stopRef.current = speak(text, () => setSpeaking(false));
      }}
    >
      <Animated.View
        style={[
          styles.btn,
          { width: size, height: size, borderRadius: size / 2, backgroundColor: speaking ? world.accent : WHITE },
          style,
        ]}
      >
        <Icon name="volume" size={size * 0.52} color={speaking ? world.onAccent : INK} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { borderWidth: 2.5, borderColor: INK, alignItems: 'center', justifyContent: 'center', boxShadow: `0px 3px 0px ${INK}` },
});
