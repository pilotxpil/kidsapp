import * as THREE from 'three';
import type { PetBoostId } from '@kidsapp/shared';
import type { SfxName } from '../../sfx';
import { PetAnimator } from '../anim';
import type { GhostRun } from './ghost';
import { buildPet, type CharLook, type Rig } from '../characters';
import { buildSparkle } from '../food';
import { addLights, makeKit, type Kit } from '../kit';

export type GameStatus = {
  score: number;
  sparkles: number;
  /** Lives left (run, gates). */
  hearts?: number;
  maxHearts?: number;
  /** Gates: the exercise to solve. */
  question?: string;
  /** Races: whose ghost it is, and how many metres it is ahead (below 0: behind). */
  ghost?: { name: string; gap: number };
  /** 0–1 (catch: the hunger bar). */
  bar?: number;
  combo?: number;
  shield: boolean;
  magnet: boolean;
};

export interface GameHooks {
  /** Called a few times a second and on every pickup. */
  status: (s: GameStatus) => void;
  /** Big word on screen ("מגן!"). */
  shout: (text: string) => void;
  sfx: (name: SfxName, volume?: number) => void;
  haptic: (kind: 'tap' | 'hit') => void;
  over: () => void;
}

export interface GameOptions {
  look: CharLook;
  aspect: number;
  boosts: PetBoostId[];
  /** Sparkles this run can still pay; past it pickups only add score. */
  sparkleCap: number;
  hooks: GameHooks;
  /** Gates: the kid's school grade. */
  grade?: number;
  /** A race: this seed builds the course, and the score is the distance alone. */
  seed?: number;
  ghost?: GhostRun;
}

export type Swipe = 'left' | 'right' | 'up' | 'down';

type Bit = { mesh: THREE.Mesh; vel: THREE.Vector3; life: number; ttl: number };

/** What the three mini games share: the scene, the kid's own pet, pickups, particles and the end. */
export abstract class PetGame {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  protected kit: Kit = makeKit();
  protected rig: Rig;
  protected anim: PetAnimator;
  protected pet = new THREE.Group();
  protected hooks: GameHooks;
  protected sky = new THREE.Color(0x8fd0ff);
  protected t = 0;
  protected score = 0;
  protected sparkles = 0;
  protected ended = false;
  /** Countdown and menus freeze the world but keep it drawn. */
  running = false;
  /** Seconds actually played (the server checks the score against it). */
  seconds = 0;
  protected shield: boolean;
  protected magnet: number;
  private double: boolean;
  private cap: number;
  private bits: Bit[] = [];
  private bitIx = 0;
  private endIn = 0;
  private sinceStatus = 0;
  private bubble: THREE.Mesh;
  private sparkleProto: THREE.Group;

  constructor(protected opts: GameOptions) {
    this.hooks = opts.hooks;
    this.cap = opts.sparkleCap;
    this.shield = opts.boosts.includes('shield');
    this.magnet = opts.boosts.includes('magnet') ? 25 : 0;
    this.double = opts.boosts.includes('double');
    this.camera = new THREE.PerspectiveCamera(50, opts.aspect, 0.1, 120);
    this.scene.background = this.sky;
    addLights(this.scene);
    this.rig = buildPet(this.kit, { ...opts.look, stage: Math.max(1, opts.look.stage) });
    this.rig.root.scale.setScalar(1);
    this.anim = new PetAnimator(this.rig);
    this.pet.add(this.rig.root);
    this.scene.add(this.pet);
    this.bubble = new THREE.Mesh(new THREE.SphereGeometry(1.05, 24, 16), this.kit.flat(0x8fe6ff, { transparent: true, opacity: 0.32, depthWrite: false }));
    this.bubble.position.y = 0.95;
    this.pet.add(this.bubble);
    this.sparkleProto = this.kit.bake(buildSparkle(this.kit, 0.25));
    const dot = new THREE.SphereGeometry(0.07, 8, 6);
    for (let i = 0; i < 36; i++) {
      const mesh = new THREE.Mesh(dot, this.kit.flat([0xffffff, 0xffe066, 0xc79bff, 0xff8fc8][i % 4]!));
      mesh.visible = false;
      this.scene.add(mesh);
      this.bits.push({ mesh, vel: new THREE.Vector3(), life: 1, ttl: 1 });
    }
  }

  get result() {
    return { score: Math.floor(this.score), sparkles: Math.min(this.cap, this.sparkles) };
  }

  setAspect(aspect: number) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  swipe(_dir: Swipe) {}
  /** Finger moved sideways, in fractions of the screen width. */
  drag(_dx: number) {}

  protected newSparkle(): THREE.Object3D {
    return this.sparkleProto.clone();
  }

  protected burst(at: THREE.Vector3, n = 6, speed = 2.6) {
    for (let i = 0; i < n; i++) {
      const b = this.bits[this.bitIx++ % this.bits.length]!;
      const a = Math.random() * Math.PI * 2;
      b.mesh.position.copy(at);
      b.vel.set(Math.cos(a) * speed * (0.5 + Math.random() * 0.6), speed * (0.4 + Math.random() * 0.8), Math.sin(a) * speed * 0.5);
      b.life = 0;
      b.ttl = 0.45 + Math.random() * 0.25;
      b.mesh.visible = true;
    }
  }

  protected pickSparkle(at: THREE.Vector3) {
    const full = this.sparkles >= this.cap;
    this.sparkles = Math.min(this.cap, this.sparkles + (this.double ? 2 : 1));
    if (full && this.opts.seed == null) this.score += 2;
    this.burst(at, 5);
    this.hooks.sfx('coin', 0.5);
    this.hooks.haptic('tap');
    this.pushStatus();
  }

  protected takeShield() {
    this.shield = true;
    this.hooks.shout('מגן! 🛡️');
    this.hooks.sfx('gem');
    this.pushStatus();
  }

  protected takeMagnet(seconds = 9) {
    this.magnet = seconds;
    this.hooks.shout('מגנט! 🧲');
    this.hooks.sfx('gem');
    this.pushStatus();
  }

  /** True when the shield took the hit. */
  protected blockHit(): boolean {
    this.hooks.haptic('hit');
    if (!this.shield) return false;
    this.shield = false;
    this.hooks.shout('ניצלתם! 🛡️');
    this.hooks.sfx('whoosh');
    this.burst(this.pet.position.clone().setY(this.pet.position.y + 0.8), 12, 4);
    return true;
  }

  protected finish(delay = 1.1) {
    if (this.ended) return;
    this.ended = true;
    this.endIn = delay;
    this.hooks.sfx('error');
    this.pushStatus();
  }

  protected extraStatus(): Partial<GameStatus> {
    return {};
  }

  protected pushStatus() {
    this.sinceStatus = 0;
    this.hooks.status({ score: Math.floor(this.score), sparkles: this.sparkles, shield: this.shield, magnet: this.magnet > 0, ...this.extraStatus() });
  }

  protected abstract step(dt: number): void;
  /** Keeps idle things alive before the start and after the end. */
  protected still(_dt: number) {}

  update(dt: number) {
    this.t += dt;
    if (this.running && !this.ended) {
      this.seconds += dt;
      if (this.magnet > 0) {
        this.magnet -= dt;
        if (this.magnet <= 0) this.pushStatus();
      }
      this.step(dt);
      this.sinceStatus += dt;
      if (this.sinceStatus > 0.15) this.pushStatus();
    } else {
      this.still(dt);
      if (this.ended && this.endIn > 0) {
        this.endIn -= dt;
        if (this.endIn <= 0) this.hooks.over();
      }
    }
    this.anim.update(dt);
    this.bubble.visible = this.shield;
    this.bubble.scale.setScalar(1 + Math.sin(this.t * 5) * 0.03);
    for (const b of this.bits) {
      if (!b.mesh.visible) continue;
      b.life += dt;
      const k = b.life / b.ttl;
      if (k >= 1) {
        b.mesh.visible = false;
        continue;
      }
      b.vel.y -= 7 * dt;
      b.mesh.position.addScaledVector(b.vel, dt);
      b.mesh.scale.setScalar(1.2 * (1 - k));
    }
  }
}

export const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;
export const rand = (a: number, b: number) => a + Math.random() * (b - a);
