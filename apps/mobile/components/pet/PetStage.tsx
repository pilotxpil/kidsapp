import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Image, PanResponder, Platform, Pressable, View, type ViewStyle } from 'react-native';
import type { KidPet, PetCharId, PetEquipped, PetPlaceId, PetRoom } from '@kidsapp/shared';
import { useTheme } from '../../lib/theme-context';
import { haptic } from '../../lib/haptics';
import { playStarTapSfx } from '../../lib/sfx';
import { FOODS } from '../../lib/pet3d/food';
import { PetScene, type PetSceneLook } from '../../lib/pet3d/scene';
import type { PetShot } from '../../lib/pet3d/anim';
import { PET_CHAR_IMAGE } from '../../lib/pet-images';
import { GlSurface, canUse3D, type GlDriver } from './GlSurface';

export interface PetStageHandle {
  play: (shot: PetShot) => void;
  feed: () => void;
  hearts: () => void;
}

export interface PetTryOn {
  char?: PetCharId;
  place?: PetPlaceId;
  equipped?: PetEquipped;
  room?: PetRoom;
}

/** Keeps vertical scrolling with the page while sideways drags turn the pet. */
const WEB_TOUCH = (Platform.OS === 'web' ? { touchAction: 'pan-y', cursor: 'grab' } : null) as ViewStyle | null;

/**
 * The kid's pet, live in 3D on its island: tap for a hop or a tickle, drag sideways to turn it.
 * `tryOn` shows something the kid doesn't own yet. Without WebGL it is a still picture.
 */
export const PetStage = forwardRef<PetStageHandle, { pet: KidPet | null; tryOn?: PetTryOn | null; height: number | `${number}%`; onTap?: () => void }>(function PetStage(
  { pet, tryOn, height, onTap },
  ref
) {
  const { world } = useTheme();
  const [failed, setFailed] = useState(!canUse3D());
  const scene = useRef<PetScene | null>(null);
  const driver = useRef<GlDriver | null>(null);
  const taps = useRef(0);
  const width = useRef(360);

  const look = useMemo<PetSceneLook>(
    () => ({
      char: tryOn?.char ?? pet?.world.char ?? 'star',
      // trying something on an egg shows the pet that will hatch
      stage: tryOn ? Math.max(1, pet?.stage ?? 2) : pet?.stage ?? 2,
      equipped: { ...(pet?.equipped ?? {}), ...(tryOn?.equipped ?? {}) },
      mood: tryOn ? 'happy' : pet?.mood ?? 'happy',
      place: tryOn?.place ?? pet?.world.place ?? 'home',
      scenery: world.scenery,
      room: tryOn?.room ?? pet?.world.room,
      rank: pet?.world.rank?.id ?? null,
    }),
    [pet, tryOn, world.scenery]
  );

  useEffect(() => {
    if (failed) return;
    try {
      if (!scene.current) {
        scene.current = new PetScene(1.4);
        driver.current = scene.current;
      }
      scene.current.setLook(look);
    } catch {
      setFailed(true);
    }
  }, [look, failed]);

  useImperativeHandle(ref, () => ({
    play: (shot) => scene.current?.play(shot),
    feed: () => scene.current?.feed(FOODS[Math.floor(Math.random() * FOODS.length)]!),
    hearts: () => scene.current?.hearts(),
  }));

  const pan = useMemo(() => {
    let last = 0;
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_e, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2,
      onPanResponderGrant: (_e, g) => {
        last = g.dx;
        scene.current?.dragStart();
      },
      onPanResponderMove: (_e, g) => {
        scene.current?.drag((g.dx - last) / Math.max(1, width.current));
        last = g.dx;
      },
      onPanResponderRelease: () => scene.current?.dragEnd(),
      onPanResponderTerminate: () => scene.current?.dragEnd(),
    });
  }, []);

  const tap = () => {
    taps.current = (taps.current % 4) + 1;
    playStarTapSfx(taps.current);
    haptic.press();
    scene.current?.play(taps.current % 2 ? 'hop' : 'tickle');
    if (taps.current % 2 === 0) scene.current?.hearts(5);
    onTap?.();
  };

  return (
    <View {...pan.panHandlers} onLayout={(e) => (width.current = e.nativeEvent.layout.width)} style={[{ height, width: '100%' }, WEB_TOUCH]}>
      <Pressable onPress={tap} accessibilityRole="button" accessibilityLabel={pet?.name ?? 'פיקו'} style={{ flex: 1 }}>
        {failed ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <Image source={PET_CHAR_IMAGE[look.char]} style={{ height: '92%', aspectRatio: 1 }} resizeMode="contain" />
          </View>
        ) : (
          <GlSurface driver={driver} onFail={() => setFailed(true)} />
        )}
      </Pressable>
    </View>
  );
});
