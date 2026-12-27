import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import type { FamilyBoss } from '@kidsapp/shared';
import { haptic } from '../../lib/haptics';
import { BOSS_IMAGE } from '../../lib/pet-images';
import { BossScene } from '../../lib/pet3d/boss';
import { playSfx } from '../../lib/sfx';
import { GlSurface, canUse3D, type GlDriver } from './GlSurface';

/** The boss live in 3D with the family's pets around it. A tap makes it flinch (no damage: that takes real deeds). */
export const BossStage = forwardRef<{ hit: () => void }, { boss: FamilyBoss; height: number }>(function BossStage({ boss, height }, ref) {
  const [failed, setFailed] = useState(!canUse3D());
  const scene = useRef<BossScene | null>(null);
  const driver = useRef<GlDriver | null>(null);

  useEffect(() => {
    if (failed) return;
    try {
      if (!scene.current) {
        scene.current = new BossScene(1.4);
        driver.current = scene.current;
      }
      scene.current.set(boss.boss, boss.beaten, boss.kids);
    } catch {
      setFailed(true);
    }
  }, [boss, failed]);

  useImperativeHandle(ref, () => ({ hit: () => scene.current?.hit() }));

  return (
    <Pressable
      onPress={() => {
        haptic.press();
        playSfx('tap', { volume: 0.6 });
        scene.current?.hit();
      }}
      accessibilityRole="image"
      style={{ height, width: '100%' }}
    >
      {failed ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Image source={BOSS_IMAGE[boss.boss]} style={{ height: '92%', aspectRatio: 1 }} resizeMode="contain" />
        </View>
      ) : (
        <GlSurface driver={driver} onFail={() => setFailed(true)} />
      )}
    </Pressable>
  );
});
