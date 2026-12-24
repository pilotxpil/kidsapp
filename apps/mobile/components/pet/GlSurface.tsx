import React, { useCallback, useEffect, useRef } from 'react';
import { PixelRatio, Platform, View } from 'react-native';
import { isRunningInExpoGo } from 'expo';
import { useFocusEffect } from 'expo-router';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import type * as THREE from 'three';
import { createExpoThreeRenderer } from '../../lib/threeGl';

export function canUse3D() {
  if (Platform.OS === 'web') return typeof document !== 'undefined';
  return !isRunningInExpoGo();
}

/** Anything GlSurface can show: a scene, a camera and a clock tick. */
export interface GlDriver {
  scene: THREE.Scene;
  camera: THREE.Camera;
  update: (dt: number) => void;
  setAspect: (aspect: number) => void;
}

/**
 * One GL view with its render loop. The driver lives in a ref, so the parent can swap scenes
 * (a new game run) without paying for a new GL context. Pauses while the screen is not focused.
 */
export function GlSurface({ driver, onFail, maxDensity }: { driver: React.RefObject<GlDriver | null>; onFail: () => void; maxDensity?: number }) {
  const active = useRef(true);
  // Each GL context bumps the generation; loops from older contexts stop themselves.
  const gen = useRef(0);
  const raf = useRef<number | null>(null);
  const cleanup = useRef<(() => void) | null>(null);

  useFocusEffect(
    useCallback(() => {
      active.current = true;
      return () => {
        active.current = false;
      };
    }, [])
  );

  useEffect(
    () => () => {
      gen.current += 1;
      if (raf.current != null) cancelAnimationFrame(raf.current);
      cleanup.current?.();
      cleanup.current = null;
    },
    []
  );

  const onContextCreate = (gl: ExpoWebGLRenderingContext) => {
    const mine = ++gen.current;
    try {
      cleanup.current?.();
      const renderer = createExpoThreeRenderer(gl);
      cleanup.current = () => {
        try {
          renderer.dispose();
        } catch {
          // the native context may already be gone
        }
        // Browsers keep only a handful of live contexts; native views free theirs on unmount.
        if (Platform.OS === 'web') renderer.forceContextLoss();
      };
      let last = Date.now();
      let shown: GlDriver | null = null;
      let w = 0;
      let h = 0;
      const loop = () => {
        if (mine !== gen.current) return;
        raf.current = requestAnimationFrame(loop);
        const now = Date.now();
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const d = driver.current;
        if (!active.current || !d) return;
        if (d !== shown || w !== gl.drawingBufferWidth || h !== gl.drawingBufferHeight) {
          if (w !== gl.drawingBufferWidth || h !== gl.drawingBufferHeight) {
            w = gl.drawingBufferWidth;
            h = gl.drawingBufferHeight;
            renderer.setSize(w, h, false);
          }
          shown = d;
          if (h > 0) d.setAspect(w / h);
        }
        d.update(dt);
        renderer.render(d.scene, d.camera);
        gl.endFrameEXP();
      };
      loop();
    } catch {
      onFail();
    }
  };

  // Full-screen games on dense phones: draw at `maxDensity` and let the compositor stretch it.
  const k = maxDensity && Platform.OS !== 'web' ? Math.min(1, maxDensity / PixelRatio.get()) : 1;
  if (k >= 1) return <GLView style={{ flex: 1 }} onContextCreate={onContextCreate} />;
  const pct = `${k * 100}%` as const;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      <GLView style={{ width: pct, height: pct, transform: [{ scale: 1 / k }] }} onContextCreate={onContextCreate} />
    </View>
  );
}
