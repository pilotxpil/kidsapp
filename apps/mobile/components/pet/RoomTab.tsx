import React from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import {
  FURNITURE,
  FURNITURE_BY_ID,
  ROOM_FLOORS,
  ROOM_SPOTS,
  ROOM_SPOT_BY_ID,
  ROOM_WALLS,
  type FurnitureDef,
  type KidPet,
  type PetRoom,
  type RoomSpot,
} from '@kidsapp/shared';
import { INK, MINT, WHITE } from '../../constants/themes';
import { ROW } from '../../lib/dir';
import { haptic } from '../../lib/haptics';
import { c } from '../../lib/i18n';
import { FURNITURE_IMAGE, PET_CHAR_IMAGE } from '../../lib/pet-images';
import { useTheme } from '../../lib/theme-context';
import { Row, Sticker, ToyButton, Txt } from '../ui';
import { PickTile, Price } from './PetBits';

const MAP_H = 290;
const WALL_H = 0.42;
const SLOT = 48;

/** Where a spot is drawn on the flat map, as shares of its width and height (physical left to right, like the 3D room). */
function spotAt(s: RoomSpot): { x: number; y: number } {
  const x = 0.5 + s.x / 3.9;
  if (s.kind === 'wall') return { x, y: 0.12 + (1.95 - s.d) * 0.28 };
  return { x, y: WALL_H + 0.02 + ((s.d + 1.0) / 1.8) * 0.385 };
}

/** Put a piece in a spot; it leaves the spot it was in. `null` empties the spot. */
export function placeInRoom(room: PetRoom, spot: string, id: string | null): PetRoom {
  const items = Object.fromEntries(Object.entries(room.items).filter(([k, v]) => k !== spot && v !== id));
  if (id) items[spot] = id;
  return { ...room, items };
}

/** The room designer: a flat map of the room to pick a spot, then what to put there. */
export function RoomTab({
  pet,
  room,
  spot,
  tryingId,
  busy,
  onSpot,
  onChange,
  onTry,
  onLive,
}: {
  pet: KidPet;
  room: PetRoom;
  spot: string;
  tryingId?: string;
  busy: boolean;
  onSpot: (id: string) => void;
  onChange: (room: PetRoom) => void;
  /** Something not owned yet: show it in the room with its price. */
  onTry: (def: FurnitureDef) => void;
  onLive: () => void;
}) {
  const { world } = useTheme();
  const owned = pet.world.furniture ?? [];
  const kind = ROOM_SPOT_BY_ID[spot]?.kind ?? 'floor';
  const here = room.items[spot];
  const lives = pet.world.place === 'room';

  return (
    <>
      <Row justify="center" gap={10}>
        {lives ? (
          <Txt v="caption" color="#11915D">
            {c.fam.roomLiving.replace('{name}', pet.name)} ✓
          </Txt>
        ) : (
          <ToyButton size="sm" variant="gold" title={c.fam.roomLive} loading={busy} onPress={onLive} style={{ alignSelf: 'center' }} />
        )}
      </Row>
      <Txt v="caption" muted align="center">
        {c.fam.roomSub}
      </Txt>

      {/* always left to right, like the 3D room behind it */}
      <View style={[styles.map, { backgroundColor: room.floor, direction: 'ltr' }]}>
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: `${WALL_H * 100}%`, backgroundColor: room.wall, borderBottomWidth: 5, borderColor: WHITE }} />
        <Image source={PET_CHAR_IMAGE[pet.world.char]} style={styles.pet} resizeMode="contain" />
        {ROOM_SPOTS.map((s) => {
          const id = room.items[s.id];
          const on = s.id === spot;
          const { x, y } = spotAt(s);
          const def = id ? FURNITURE_BY_ID[id] : undefined;
          return (
            <Pressable
              key={s.id}
              onPress={() => {
                haptic.select();
                onSpot(s.id);
              }}
              hitSlop={3}
              accessibilityRole="button"
              accessibilityLabel={def?.name ?? c.fam.roomEmpty}
              accessibilityState={{ selected: on }}
              style={[
                styles.spot,
                { left: `${x * 100}%`, top: `${y * 100}%` },
                def ? null : styles.empty,
                on ? styles.spotOn : null,
              ]}
            >
              {id ? (
                <Image source={FURNITURE_IMAGE[id]} style={{ width: SLOT - 8, height: SLOT - 8 }} resizeMode="contain" />
              ) : (
                <Txt size={20} align="center" color={on ? INK : 'rgba(36,21,71,0.55)'}>
                  +
                </Txt>
              )}
            </Pressable>
          );
        })}
      </View>

      <Row justify="between">
        <Txt v="title">{kind === 'wall' ? c.fam.roomPickWall : c.fam.roomPick}</Txt>
        {here ? <ToyButton size="sm" variant="secondary" title={c.fam.roomEmpty} onPress={() => onChange(placeInRoom(room, spot, null))} /> : null}
      </Row>
      <View style={styles.grid}>
        {FURNITURE.filter((f) => f.kind === kind).map((f) => {
          const mine = owned.includes(f.id);
          const placed = Object.values(room.items).includes(f.id);
          return (
            <PickTile
              key={f.id}
              width="30.5%"
              imageHeight={62}
              image={FURNITURE_IMAGE[f.id]}
              title={f.name}
              selected={here === f.id}
              trying={tryingId === f.id}
              footer={
                mine ? (
                  <Txt v="tiny" align="center" color={placed ? MINT : world.accentDark}>
                    {placed ? '✓' : c.pet.choose}
                  </Txt>
                ) : pet.world.level < f.level ? (
                  <Txt v="tiny" num muted align="center">
                    🔒 {c.pet.lockedAt.replace('{n}', String(f.level))}
                  </Txt>
                ) : (
                  <Price amount={f.cost} sparkles />
                )
              }
              onPress={() => (mine ? onChange(placeInRoom(room, spot, here === f.id ? null : f.id)) : onTry(f))}
            />
          );
        })}
      </View>

      <Sticker pad={14}>
        <View style={{ gap: 12 }}>
          <Swatches label={c.fam.roomWall} colors={ROOM_WALLS} value={room.wall} onPick={(wall) => onChange({ ...room, wall })} />
          <Swatches label={c.fam.roomFloor} colors={ROOM_FLOORS} value={room.floor} onPick={(floor) => onChange({ ...room, floor })} />
        </View>
      </Sticker>
    </>
  );
}

function Swatches({ label, colors, value, onPick }: { label: string; colors: readonly string[]; value: string; onPick: (c: string) => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Txt v="caption">{label}</Txt>
      <Row gap={10}>
        {colors.map((col, i) => (
          <Pressable
            key={col}
            onPress={() => {
              haptic.select();
              onPick(col);
            }}
            accessibilityRole="radio"
            accessibilityLabel={`${label} ${i + 1}`}
            accessibilityState={{ checked: value === col }}
            style={[styles.swatch, { backgroundColor: col }, value === col ? { borderWidth: 4, transform: [{ scale: 1.1 }] } : null]}
          />
        ))}
      </Row>
    </View>
  );
}

const styles = StyleSheet.create({
  map: { height: MAP_H, borderRadius: 22, borderWidth: 3, borderColor: INK, overflow: 'hidden' },
  pet: { position: 'absolute', left: '50%', top: '56%', width: 72, height: 72, marginLeft: -36, opacity: 0.9 },
  spot: { position: 'absolute', width: SLOT, height: SLOT, marginLeft: -SLOT / 2, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 2.5, borderColor: 'transparent' },
  empty: { borderColor: 'rgba(36,21,71,0.45)', borderStyle: 'dashed', backgroundColor: 'rgba(255,255,255,0.35)' },
  spotOn: { borderColor: INK, borderStyle: 'solid', backgroundColor: '#FFE066' },
  grid: { flexDirection: ROW, flexWrap: 'wrap', gap: 12, justifyContent: 'center' },
  swatch: { width: 40, height: 40, borderRadius: 14, borderWidth: 2.5, borderColor: INK },
});
