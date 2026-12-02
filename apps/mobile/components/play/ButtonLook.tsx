import React from 'react';
import { View } from 'react-native';
import { INK } from '../../constants/themes';
import { useTheme } from '../../lib/theme-context';
import { Txt } from '../ui';

/** Looks like a small ToyButton but is not one — for inside a card that is itself pressable. */
export function ButtonLook({ title }: { title: string }) {
  const { world } = useTheme();
  return (
    <View style={{ paddingBottom: 3 }}>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, top: 3, borderRadius: 13, backgroundColor: INK }} />
      <View
        style={{
          backgroundColor: world.accent,
          borderRadius: 13,
          borderWidth: 2.5,
          borderColor: INK,
          paddingHorizontal: 14,
          height: 38,
          justifyContent: 'center',
        }}
      >
        <Txt v="button" size={14} color={world.onAccent} align="center">
          {title}
        </Txt>
      </View>
    </View>
  );
}
