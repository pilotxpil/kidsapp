import * as THREE from 'three';
import { FOODS, buildFood, buildSock } from '../food';
import { PetGame, pick, rand, type GameOptions, type GameStatus } from './base';

const HALF = 2.15;
const SIZE = 0.78;
const TOP = 6.6;

interface Drop {
  kind: 'food' | 'sock' | 'sparkle' | 'shield' | 'magnet';
  node: THREE.Object3D;
  x: number;
  y: number;
  v: number;
  sway: number;
  phase: number;
}

const SKIES = [0xffc48a, 0xff9fc4, 0x9b8bff, 0x5fb8f5, 0x5fd6a8, 0xffd06a];

/** It rains food. Every bite fills the belly; it empties faster and faster, and socks ruin it. */
export class CatchGame extends PetGame {
  private x = 0;
  private aim = 0;
  private belly = 0.75;
  private combo = 0;
  private wait = 0.4;
  private wave = 0;
  private drops: Drop[] = [];
  private protos = new Map<string, THREE.Object3D>();
  private ground: THREE.Object3D;
  private clouds: THREE.Object3D[] = [];
  private time = 0;

  constructor(opts: GameOptions) {
    super(opts);
    this.sky.setHex(SKIES[0]!);
    this.pet.scale.setScalar(SIZE);
    const kit = this.kit;
    const table = new THREE.Group();
    const plate = kit.part(new THREE.CylinderGeometry(3.3, 3.1, 0.3, 40), kit.toon(0xffffff), 0.045);
    plate.position.y = -0.17;
    const cloth = kit.part(new THREE.CylinderGeometry(5.4, 5.6, 0.3, 40), kit.toon(0xff6f91), 0.045);
    cloth.position.y = -0.5;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(3.0, 0.05, 8, 60), kit.toon(0x7ad0ff));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = -0.01;
    table.add(plate, cloth, rim);
    this.ground = kit.bake(table);
    this.scene.add(this.ground);
    for (let i = 0; i < 4; i++) {
      const c = this.proto('cloud', () => {
        const g = new THREE.Group();
        for (const [x, y, r] of [[-0.8, 0, 0.5], [0, 0.15, 0.7], [0.8, 0, 0.55]] as const) {
          const b = kit.ball(kit.toon(0xffffff), r, r * 0.8, r * 0.7, 0.04, 16);
          b.position.set(x, y, 0);
          g.add(b);
        }
        return g;
      });
      c.position.set(-3 + i * 2, TOP - 0.35 + (i % 2) * 0.35, -1.6);
      this.scene.add(c);
      this.clouds.push(c);
    }
    this.setAspect(opts.aspect);
  }

  setAspect(aspect: number) {
    super.setAspect(aspect);
    this.camera.fov = 46;
    const half = Math.tan(((this.camera.fov / 2) * Math.PI) / 180);
    const z = Math.max((HALF + 0.75) / (half * Math.min(1.2, aspect)), 3.9 / half);
    this.camera.position.set(0, 3.6, z);
    this.camera.lookAt(0, 2.75, 0);
    this.camera.updateProjectionMatrix();
  }

  private proto(key: string, make: () => THREE.Object3D): THREE.Object3D {
    let p = this.protos.get(key);
    if (!p) {
      p = this.kit.bake(make());
      this.protos.set(key, p);
    }
    return p.clone();
  }

  private drop(kind: Drop['kind']) {
    const kit = this.kit;
    let node: THREE.Object3D;
    if (kind === 'food') {
      const id = pick(FOODS);
      node = this.proto(id, () => buildFood(kit, id));
      node.scale.setScalar(1.35);
    } else if (kind === 'sock') {
      node = this.proto('sock', () => buildSock(kit));
      node.scale.setScalar(1.3);
    } else if (kind === 'sparkle') {
      node = this.newSparkle();
      node.scale.setScalar(1.2);
    } else if (kind === 'shield') {
      node = this.proto('shield', () => kit.ball(kit.toon(0x5fd4ff), 0.3, 0.3, 0.3, 0.03, 16));
    } else {
      node = this.proto('magnet', () => {
        const g = new THREE.Group();
        g.add(kit.part(new THREE.TorusGeometry(0.22, 0.085, 10, 20, Math.PI), kit.toon(0xff4d5e), 0.03, true));
        for (const sx of [-1, 1]) {
          const tip = kit.part(new THREE.CylinderGeometry(0.085, 0.085, 0.16, 14), kit.toon(0xffffff), 0.03);
          tip.position.set(sx * 0.22, -0.09, 0);
          g.add(tip);
        }
        return g;
      });
    }
    const fast = Math.min(1, this.time / 110);
    const d: Drop = { kind, node, x: rand(-HALF, HALF), y: TOP + 0.4, v: rand(2.1, 2.7) + fast * 2.9, sway: Math.random() < 0.25 + fast * 0.3 ? rand(0.3, 0.8) : 0, phase: rand(0, 6) };
    node.position.set(d.x, d.y, 0);
    this.scene.add(node);
    this.drops.push(d);
  }

  drag(dx: number) {
    if (this.ended) return;
    this.aim = Math.max(-HALF, Math.min(HALF, this.aim + dx * HALF * 2.7));
  }

  protected extraStatus(): Partial<GameStatus> {
    return { bar: this.belly, combo: this.combo };
  }

  protected still(dt: number) {
    this.anim.loop = this.ended ? 'sad' : 'idle';
    this.pet.position.x = this.x;
    for (const d of this.drops) {
      d.y -= d.v * dt;
      d.node.position.y = d.y;
      if (d.y < 0) d.node.visible = false;
    }
  }

  protected step(dt: number) {
    this.time += dt;
    const fast = Math.min(1, this.time / 110);
    const dx = this.aim - this.x;
    this.x += dx * Math.min(1, dt * 15);
    this.pet.position.x = this.x;
    const moving = Math.abs(dx) > 0.12;
    this.anim.loop = moving ? 'run' : 'idle';
    this.pet.rotation.y += ((moving ? Math.sign(dx) * 0.85 : 0) - this.pet.rotation.y) * Math.min(1, dt * 12);

    this.belly = Math.max(0, this.belly - dt * (0.05 + fast * 0.075 + this.time * 0.00025));
    if (this.belly <= 0) {
      this.finish();
      return;
    }

    const wave = Math.floor(this.time / 22);
    if (wave !== this.wave) {
      this.wave = wave;
      this.hooks.shout(`גל ${wave + 1}! 🌧️`);
      this.hooks.sfx('star3', 0.7);
    }
    this.sky.lerp(new THREE.Color(SKIES[wave % SKIES.length]!), Math.min(1, dt));
    this.clouds.forEach((c, i) => (c.position.x = -3 + i * 2 + Math.sin(this.t * 0.6 + i * 2) * 0.35));

    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = rand(0.8, 1.1) * (0.92 - fast * 0.52);
      const r = Math.random();
      this.drop(r < 0.16 + fast * 0.2 ? 'sock' : r < 0.4 + fast * 0.16 ? 'sparkle' : r > 0.985 && !this.shield ? 'shield' : r > 0.965 ? 'magnet' : 'food');
    }

    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]!;
      d.y -= d.v * dt;
      if (this.magnet > 0 && d.kind !== 'sock' && d.y < 4) d.x += (this.x - d.x) * Math.min(1, dt * 5);
      const x = Math.max(-HALF, Math.min(HALF, d.x + Math.sin(this.t * 2.4 + d.phase) * d.sway));
      d.node.position.set(x, d.y, 0);
      d.node.rotation.z = Math.sin(this.t * 2 + d.phase) * 0.35;
      d.node.rotation.y = d.kind === 'sparkle' ? this.t * 3 : Math.sin(this.t * 1.5 + d.phase) * 0.6;
      const caught = d.y < 1.55 && d.y > 0.25 && Math.abs(x - this.x) < (d.kind === 'sock' ? 0.55 : 0.8);
      if (caught) {
        this.take(d);
      } else if (d.y < 0.05) {
        if (d.kind === 'food') {
          this.combo = 0;
          this.burst(new THREE.Vector3(x, 0.1, 0), 4, 1.8);
        }
      } else continue;
      d.node.removeFromParent();
      this.drops.splice(i, 1);
      if (this.ended) return;
    }
  }

  private take(d: Drop) {
    const at = d.node.position.clone();
    switch (d.kind) {
      case 'food': {
        this.combo += 1;
        const times = Math.min(5, 1 + Math.floor(this.combo / 5));
        this.score += 5 * times;
        this.belly = Math.min(1, this.belly + 0.115);
        this.burst(at, 6);
        this.hooks.sfx(this.combo % 5 === 0 ? 'star2' : 'tap', 0.7);
        this.hooks.haptic('tap');
        if (this.combo % 5 === 0 && times <= 5 && this.combo <= 20) this.hooks.shout(`קומבו ×${times}! 🔥`);
        this.anim.play('hop');
        this.pushStatus();
        break;
      }
      case 'sparkle':
        this.pickSparkle(at);
        break;
      case 'shield':
        this.takeShield();
        break;
      case 'magnet':
        this.takeMagnet();
        break;
      case 'sock':
        if (this.blockHit()) break;
        this.combo = 0;
        this.belly = Math.max(0, this.belly - 0.3);
        this.anim.play('hurt');
        this.hooks.sfx('error', 0.8);
        this.hooks.shout('איכס! 🧦');
        this.burst(at, 8, 3);
        this.pushStatus();
        if (this.belly <= 0) this.finish();
        break;
    }
  }
}
