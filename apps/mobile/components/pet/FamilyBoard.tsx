import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import type { PetBoardRow } from '@kidsapp/shared';
import { INK, LINE } from '../../constants/themes';
import { ROW } from '../../lib/dir';
import { c } from '../../lib/i18n';
import { PET_CHAR_IMAGE } from '../../lib/pet-images';
import { Txt, formatNum } from '../ui';

const MEDAL = ['🥇', '🥈', '🥉'];

/** This week's scores in one game, each kid with their own pet. */
export function FamilyBoardList({ rows, meId, unit }: { rows: PetBoardRow[]; meId: string; unit: string }) {
  return (
    <View style={{ gap: 6 }}>
      {rows.map((r, i) => {
        const me = r.kidId === meId;
        return (
          <View key={r.kidId} style={[styles.row, me ? styles.me : null]}>
            <Txt size={18} style={{ width: 26 }} align="center" num>
              {MEDAL[i] ?? i + 1}
            </Txt>
            <Image source={PET_CHAR_IMAGE[r.char]} style={{ width: 34, height: 34 }} resizeMode="contain" />
            <Txt v="title" size={15} numberOfLines={1} style={{ flex: 1 }}>
              {me ? c.pet.boardMe : r.name}
            </Txt>
            <Txt v="caption" num>
              {formatNum(r.score)} {unit}
            </Txt>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: ROW, alignItems: 'center', gap: 8, borderRadius: 14, borderWidth: 2, borderColor: LINE, paddingHorizontal: 8, paddingVertical: 4 },
  me: { borderColor: INK, backgroundColor: '#FFF4CC' },
});
