import * as THREE from 'three';
import type { PetTrickId } from '@kidsapp/shared';
import type { Rig } from './characters';

/** Loops: keep going until changed. */
export type PetLoop = 'idle' | 'run' | 'air' | 'slide' | 'sad' | 'sleep';
/** One-shots: play once over the loop, then fall back to it. */
export type PetShot = PetTrickId | 'hop' | 'eat' | 'tickle' | 'hurt' | 'cheer';

const LENGTH: Record<PetShot, number> = {
  wave: 1.7,
  spin: 1.1,
  dance: 4.2,
  flip: 1.1,
  fly: 4,
  ninja: 2.4,
  hop: 0.65,
  eat: 1.9,
  tickle: 1.1,
  hurt: 0.7,
  cheer: 1.8,
};
const TAU = Math.PI * 2;
const ease = (k: number) => k * k * (3 - 2 * k);
/** 0 → 1 → 0 with soft shoulders. */
const hold = (k: number, edge = 0.18) => ease(Math.min(1, Math.min(k, 1 - k) / edge));

/**
 * Moves a character. Every frame starts from the rest pose, adds the loop, then the one-shot on
 * top, so poses never drift and any two can meet.
 */
export class PetAnimator {
  loop: PetLoop = 'idle';
  speed = 1;
  private t = Math.random() * 10;
  private shot: PetShot | null = null;
  private k = 0;
  private nextBlink = 1.5;
  private blinkT = -1;

  constructor(private rig: Rig) {}

  play(shot: PetShot) {
    this.shot = shot;
    this.k = 0;
  }

  get busy() {
    return this.shot != null;
  }

  update(dt: number) {
    const { rig } = this;
    this.t += dt;
    const t = this.t;
    const { body, head, arms, legs, ears, tail, wings } = rig;

    // ---- rest pose
    body.position.set(0, 0, 0);
    body.rotation.set(0, 0, 0);
    body.scale.set(1, 1, 1);
    head.rotation.set(0, 0, 0);
    arms.forEach((a) => a.rotation.set(0, 0, a.userData.rest as number));
    legs.forEach((l) => l.rotation.set(0, 0, 0));
    ears.forEach((e, i) => e.rotation.set(Math.sin(t * 2.1 + i) * 0.05, 0, (e.userData.rest as number) + Math.sin(t * 1.7 + i * 2) * 0.04));
    if (tail) tail.rotation.set(0, Math.sin(t * 2.6) * 0.35, 0);
    let flap = Math.sin(t * 3) * 0.18;
    let squash = 1;
    let face: Parameters<Rig['setFace']>[0] = 'happy';

    // ---- loop
    switch (this.loop) {
      case 'idle': {
        squash = 1 + Math.sin(t * 2.4) * 0.022;
        head.rotation.z = Math.sin(t * 1.1) * 0.05;
        head.rotation.y = Math.sin(t * 0.7) * 0.12;
        arms.forEach((a, i) => (a.rotation.z += (i ? 1 : -1) * Math.sin(t * 2.4) * 0.06));
        break;
      }
      case 'run': {
        const s = t * 11 * this.speed;
        legs.forEach((l, i) => (l.rotation.x = Math.sin(s + i * Math.PI) * 1.05));
        arms.forEach((a, i) => (a.rotation.x = Math.sin(s + (i + 1) * Math.PI) * 0.95));
        body.position.y = Math.abs(Math.sin(s)) * 0.1;
        body.rotation.x = 0.16;
        body.rotation.z = Math.sin(s) * 0.05;
        ears.forEach((e, i) => (e.rotation.x = -0.28 + Math.sin(s * 2 + i) * 0.1));
        flap = Math.sin(t * 12) * 0.35;
        break;
      }
      case 'air': {
        legs.forEach((l, i) => (l.rotation.x = i ? 0.75 : -0.5));
        arms.forEach((a, i) => (a.rotation.z = (i ? 1 : -1) * 2.2));
        ears.forEach((e) => (e.rotation.x = 0.25));
        flap = Math.sin(t * 22) * 0.6;
        face = 'open';
        break;
      }
      case 'slide': {
        body.rotation.x = -1.15;
        body.position.set(0, 0.16, 0.35);
        legs.forEach((l, i) => (l.rotation.x = i ? 0.35 : 0.1));
        arms.forEach((a, i) => (a.rotation.z = (i ? 1 : -1) * 1.5));
        head.rotation.x = 0.55;
        break;
      }
      case 'sad': {
        head.rotation.x = 0.2;
        head.rotation.z = Math.sin(t * 0.9) * 0.05;
        squash = 0.97 + Math.sin(t * 1.4) * 0.015;
        if (tail) tail.rotation.y *= 0.2;
        face = 'sad';
        break;
      }
      case 'sleep': {
        squash = 0.97 + Math.sin(t * 1.3) * 0.035;
        head.rotation.set(0.16, 0, 0.16);
        face = 'closed';
        break;
      }
    }

    // ---- one-shot
    if (this.shot) {
      this.k += dt / LENGTH[this.shot];
      const k = Math.min(1, this.k);
      const h = hold(k);
      switch (this.shot) {
        case 'hop': {
          const up = Math.sin(k * Math.PI);
          body.position.y += up * 0.55;
          squash = k < 0.14 ? 0.86 : k > 0.88 ? 0.9 : 1 + up * 0.08;
          arms.forEach((a, i) => (a.rotation.z = (a.userData.rest as number) + (i ? 1 : -1) * up * 1.7));
          face = 'open';
          break;
        }
        case 'wave': {
          const a = arms[1]!;
          a.rotation.z = THREE.MathUtils.lerp(a.rotation.z, 2.55 + Math.sin(this.k * 26) * 0.35, h);
          body.rotation.z += -0.08 * h;
          head.rotation.z += 0.12 * h;
          face = 'open';
          break;
        }
        case 'spin': {
          body.rotation.y += ease(k) * TAU * 2;
          body.position.y += Math.sin(k * Math.PI) * 0.5;
          arms.forEach((a, i) => (a.rotation.z = (i ? 1 : -1) * 1.6 * h));
          face = 'open';
          break;
        }
        case 'dance': {
          const b = this.k * LENGTH.dance * 5.2;
          body.position.x = Math.sin(b * 0.5) * 0.2 * h;
          body.position.y += Math.abs(Math.sin(b)) * 0.13 * h;
          body.rotation.z += Math.sin(b * 0.5) * 0.22 * h;
          body.rotation.y += Math.sin(b * 0.25) * 0.7 * h + (k > 0.62 && k < 0.86 ? ease((k - 0.62) / 0.24) * TAU : 0);
          head.rotation.z += -Math.sin(b * 0.5) * 0.2 * h;
          arms.forEach((a, i) => {
            const side = i ? 1 : -1;
            a.rotation.z = THREE.MathUtils.lerp(a.rotation.z, side * (1.6 + Math.sin(b + i * Math.PI) * 0.95), h);
          });
          legs.forEach((l, i) => (l.rotation.x = Math.max(0, Math.sin(b * 0.5 + i * Math.PI)) * -0.6 * h));
          face = 'open';
          break;
        }
        case 'flip': {
          // spins around the middle of the body, not the feet
          const a = -ease(k) * TAU;
          const mid = rig.height * 0.5;
          const up = Math.sin(k * Math.PI) * 0.95;
          body.rotation.x += a;
          body.position.y += up + mid - Math.cos(a) * mid;
          body.position.z += -Math.sin(a) * mid;
          squash = k > 0.92 ? 0.88 : 1;
          face = 'wow';
          break;
        }
        case 'fly': {
          body.position.y += h * (0.85 + Math.sin(this.k * 15) * 0.09);
          body.position.x = Math.sin(this.k * TAU) * 0.55 * h;
          body.rotation.z += -Math.cos(this.k * TAU) * 0.35 * h;
          body.rotation.x += 0.3 * h;
          arms.forEach((a, i) => (a.rotation.z = THREE.MathUtils.lerp(a.rotation.z, (i ? 1 : -1) * 2.75, h)));
          legs.forEach((l, i) => (l.rotation.x = (0.45 + Math.sin(this.k * 26 + i * 3) * 0.2) * h));
          flap = Math.sin(t * 24) * 0.7;
          face = 'open';
          break;
        }
        case 'ninja': {
          const beat = Math.min(2, Math.floor(this.k * 3));
          const inBeat = hold((this.k * 3) % 1, 0.22);
          body.rotation.y += (beat === 0 ? 0.6 : beat === 1 ? -0.6 : 0) * inBeat + (beat === 2 ? ease((this.k * 3) % 1) * TAU : 0);
          body.position.y += beat === 2 ? inBeat * 0.55 : 0;
          if (beat < 2) {
            arms[beat]!.rotation.set(-1.55 * inBeat, 0, (arms[beat]!.userData.rest as number) * (1 - inBeat));
          } else {
            legs[1]!.rotation.x = -1.5 * inBeat;
            arms.forEach((a, i) => (a.rotation.z = (i ? 1 : -1) * 1.5 * inBeat));
          }
          face = inBeat > 0.5 ? 'wow' : 'happy';
          break;
        }
        case 'eat': {
          head.rotation.x += k < 0.3 ? -0.2 * h : Math.sin(this.k * 34) * 0.06 * h;
          squash = 1 + Math.sin(this.k * 34) * 0.025 * h;
          arms.forEach((a, i) => (a.rotation.z = THREE.MathUtils.lerp(a.rotation.z, (i ? 1 : -1) * 0.25, h)));
          arms.forEach((a) => (a.rotation.x = -1.2 * h));
          face = k < 0.34 ? 'open' : Math.sin(this.k * 34) > 0 ? 'wow' : 'happy';
          break;
        }
        case 'tickle': {
          body.rotation.z += Math.sin(this.k * 38) * 0.12 * h;
          squash = 1 + Math.sin(this.k * 38) * 0.05 * h;
          arms.forEach((a, i) => (a.rotation.z = (a.userData.rest as number) + (i ? 1 : -1) * Math.abs(Math.sin(this.k * 20)) * 0.8 * h));
          face = 'open';
          break;
        }
        case 'hurt': {
          body.rotation.x += -0.6 * h;
          body.position.y += Math.sin(k * Math.PI) * 0.3;
          face = 'sad';
          break;
        }
        case 'cheer': {
          const b = Math.abs(Math.sin(this.k * Math.PI * 3));
          body.position.y += b * 0.4;
          arms.forEach((a, i) => (a.rotation.z = THREE.MathUtils.lerp(a.rotation.z, (i ? 1 : -1) * (2.5 + Math.sin(this.k * 20) * 0.2), h)));
          face = 'open';
          break;
        }
      }
      if (this.k >= 1) this.shot = null;
    }

    body.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
    wings.forEach((w) => (w.rotation.y = (w.userData.rest as number) - (w.userData.side as number) * flap));

    // ---- face & blink
    rig.setFace(face);
    this.nextBlink -= dt;
    if (this.nextBlink <= 0) {
      this.blinkT = 0;
      this.nextBlink = 2 + Math.random() * 3.5;
    }
    if (this.blinkT >= 0) {
      this.blinkT += dt / 0.2;
      rig.blink(this.blinkT >= 1 ? 0 : Math.sin(this.blinkT * Math.PI));
      if (this.blinkT >= 1) this.blinkT = -1;
    }
    for (const f of rig.extras) f(t, dt);
  }
}
