import * as THREE from 'three';
import { GHOST_MAX_SAMPLES, GHOST_STEP, seededRandom } from '@kidsapp/shared';
import { makeKit } from '../kit';
import { Ghost } from './ghost';
import { PetGame, pick, rand, type GameOptions, type GameStatus, type Swipe } from './base';

type Kit = ReturnType<typeof makeKit>;
export const LANE = 1.3;
const SEG = 16;
const SEGS = 6;
const SIZE = 0.68;
const HERO_Z = 0;

interface Biome {
  name: string;
  sky: number;
  ground: number;
  lane: number;
  decor: Array<(kit: Kit) => THREE.Object3D>;
}

const put = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T => {
  o.position.set(x, y, z);
  return o;
};
const group = (...list: THREE.Object3D[]) => {
  const g = new THREE.Group();
  if (list.length) g.add(...list);
  return g;
};
const tree = (trunk: number, leaf: number) => (kit: Kit) =>
  group(put(kit.stick(kit.toon(trunk), 0.13, 0.7), 0, 0.45, 0), put(kit.ball(kit.toon(leaf), 0.62, 0.68, 0.62, 0.04, 16), 0, 1.4, 0), put(kit.ball(kit.toon(leaf), 0.4, 0.4, 0.4, 0.035, 14), 0.42, 1.12, 0.2));
const cones = (color: number, tip: number) => (kit: Kit) =>
  group(...[[0.65, 0.62], [1.12, 0.47], [1.55, 0.32]].map(([y, r], i) => put(kit.part(new THREE.ConeGeometry(r!, 0.8, 12), kit.toon(i === 2 ? tip : color), 0.035), 0, y!, 0)));
const lolly = (c1: number, c2: number) => (kit: Kit) => {
  const top = kit.part(new THREE.CylinderGeometry(0.55, 0.55, 0.2, 24), kit.toon(c1), 0.04);
  top.rotation.x = Math.PI / 2;
  const swirl = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.07, 8, 24), kit.toon(c2));
  return group(put(kit.stick(kit.toon(0xffffff), 0.07, 1.2), 0, 0.6, 0), put(top, 0, 1.6, 0), put(swirl, 0, 1.6, 0.1));
};
const palm = (kit: Kit) => {
  const g = group();
  for (let i = 0; i < 5; i++) g.add(put(kit.ball(kit.toon(0xb98348), 0.15 - i * 0.012, 0.2, 0.15 - i * 0.012, 0.03, 12), i * i * 0.022, 0.18 + i * 0.32, 0));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const leaf = kit.ball(kit.toon(0x2fae5a), 0.55, 0.06, 0.17, 0.028, 12);
    leaf.position.set(0.35 + Math.cos(a) * 0.45, 1.72, Math.sin(a) * 0.45);
    leaf.rotation.set(0, -a, -0.35);
    leaf.rotation.order = 'YXZ';
    g.add(leaf);
  }
  return g;
};
const crystal = (color: number) => (kit: Kit) =>
  group(...[[0, 0.75, 0.32, 0], [0.38, 0.45, 0.22, -0.35], [-0.35, 0.4, 0.2, 0.4]].map(([x, y, r, tilt]) => {
    const c = kit.part(new THREE.OctahedronGeometry(r!, 0).scale(1, 2.3, 1), kit.toon(color, { emissive: color, emissiveIntensity: 0.25 }), 0.03);
    c.rotation.z = tilt!;
    return put(c, x!, y!, 0);
  }));
const planet = (color: number, ring: number) => (kit: Kit) => {
  const r = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.07, 8, 32), kit.toon(ring));
  r.rotation.x = 1.25;
  return group(put(kit.ball(kit.toon(color), 0.55, 0.55, 0.55, 0.04, 20), 0, 1.7, 0), put(r, 0, 1.7, 0));
};
const mushroom = (kit: Kit) => {
  const cap = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.6, 0.45, 0.6);
  return group(put(kit.stick(kit.toon(0xfff2dc), 0.2, 0.35), 0, 0.35, 0), put(kit.part(cap, kit.toon(0xff4d5e), 0.04), 0, 0.62, 0), ...[[0.25, 0.92, 0.32], [-0.28, 0.88, 0.34], [0, 1.04, 0.1]].map(([x, y, z]) => put(kit.ball(kit.toon(0xffffff), 0.1, 0.1, 0.1, 0, 10), x!, y!, z!)));
};
const rock = (color: number) => (kit: Kit) => group(put(kit.part(new THREE.IcosahedronGeometry(0.5, 0), kit.toon(color), 0.04), 0, 0.3, 0), put(kit.part(new THREE.IcosahedronGeometry(0.28, 0), kit.toon(color), 0.035), 0.5, 0.18, 0.2));

/** The scenery changes every few hundred metres, then starts over faster. */
const BIOMES: Biome[] = [
  { name: 'האחו', sky: 0x86d0ff, ground: 0x6fd36a, lane: 0xf3d9a0, decor: [tree(0x9a6a3a, 0x37b45c), tree(0x9a6a3a, 0x7ccf45), mushroom] },
  { name: 'החוף', sky: 0x5fd8f5, ground: 0xf9dc95, lane: 0xe8b86a, decor: [palm, palm, rock(0xd9c7a8)] },
  { name: 'ארץ הממתקים', sky: 0xffb8dd, ground: 0xff9fd0, lane: 0xfff0f7, decor: [lolly(0xff5d8f, 0xffffff), lolly(0x7ae0ff, 0xffffff), lolly(0xb98bff, 0xffe066)] },
  { name: 'ארץ השלג', sky: 0xa9d8ff, ground: 0xffffff, lane: 0xc4e4fa, decor: [cones(0x2f9e6a, 0xffffff), cones(0x3fb07f, 0xffffff), rock(0xbcd6ee)] },
  { name: 'הר הגעש', sky: 0xffa25e, ground: 0x6a4a78, lane: 0x8f6a94, decor: [rock(0x4b3560), crystal(0xff4f6d), crystal(0xffa92e)] },
  { name: 'החלל', sky: 0x33246e, ground: 0x5a44b8, lane: 0x8a74e8, decor: [planet(0xff8fc8, 0xffe066), planet(0x5fe0c8, 0xffffff), crystal(0x7ae0ff)] },
];
const BIOME_LENGTH = 260;

type ThingKind = 'low' | 'high' | 'wall' | 'mover' | 'sparkle' | 'shield' | 'magnet';
interface Thing {
  kind: ThingKind;
  node: THREE.Object3D;
  x: number;
  y: number;
  z: number;
  phase: number;
  hit: boolean;
}
interface Segment {
  node: THREE.Group;
  ground: THREE.MeshToonMaterial;
  lane: THREE.MeshToonMaterial;
  decor: THREE.Object3D[];
  z: number;
}

/** Endless three-lane runner. */
export class RunGame extends PetGame {
  private lane = 1;
  protected x = 0;
  private y = 0;
  private vy = 0;
  private slide = 0;
  protected hearts = 2;
  protected safe = 0;
  private speed = 8;
  private dist = 0;
  protected nextRow = 26;
  private rows = 0;
  private biome = 0;
  private segs: Segment[] = [];
  private things: Thing[] = [];
  private protos = new Map<string, THREE.Object3D>();
  private pool = new Map<ThingKind, THREE.Object3D[]>();
  private stumble = 0;
  /** Races: the same course for both kids, and the first one's run as a ghost. */
  private race: boolean;
  private rnd: () => number = Math.random;
  private ghost: Ghost | null = null;
  private passedGoal = false;
  /** This run as a ghost for later: GHOST_STEP samples of three integers. */
  readonly trace: number[] = [];

  constructor(opts: GameOptions) {
    super(opts);
    this.race = opts.seed != null;
    this.sky.setHex(BIOMES[0]!.sky);
    this.scene.fog = new THREE.Fog(this.sky.getHex(), 26, 62);
    this.pet.scale.setScalar(SIZE);
    this.pet.rotation.y = Math.PI;
    this.setAspect(opts.aspect);
    for (let i = 0; i < SEGS; i++) this.segs.push(this.newSegment(8 - i * SEG));
    this.anim.loop = 'idle';
    if (opts.ghost) {
      this.ghost = new Ghost(opts.ghost, SIZE);
      this.scene.add(this.ghost.node);
    }
  }

  setAspect(aspect: number) {
    super.setAspect(aspect);
    this.camera.fov = aspect < 0.7 ? 58 : 48;
    const x = this.camera.position.x;
    this.camera.position.set(0, 3.5, 5.6);
    this.camera.lookAt(0, 0.95, -4.2);
    this.camera.position.x = x;
    this.camera.updateProjectionMatrix();
  }

  protected proto(key: string, make: () => THREE.Object3D): THREE.Object3D {
    let p = this.protos.get(key);
    if (!p) {
      p = this.kit.bake(make());
      this.protos.set(key, p);
    }
    return p.clone();
  }

  private newSegment(z: number): Segment {
    const ground = this.kit.toon(0xffffff);
    const lane = this.kit.toon(0xffffff);
    const node = new THREE.Group();
    node.add(put(new THREE.Mesh(new THREE.BoxGeometry(60, 0.2, SEG), ground), 0, -0.14, -SEG / 2));
    for (const i of [-1, 0, 1]) node.add(put(new THREE.Mesh(new THREE.BoxGeometry(LANE * 0.94, 0.2, SEG), lane), i * LANE, -0.1, -SEG / 2));
    node.position.z = z;
    this.scene.add(node);
    const seg: Segment = { node, ground, lane, decor: [], z };
    this.dress(seg, 0);
    return seg;
  }

  private dress(seg: Segment, at: number) {
    const index = Math.floor(at / BIOME_LENGTH) % BIOMES.length;
    const b = BIOMES[index]!;
    seg.ground.color.setHex(b.ground);
    seg.lane.color.setHex(b.lane);
    seg.decor.forEach((d) => d.removeFromParent());
    seg.decor = [];
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const n = Math.floor(Math.random() * b.decor.length);
        const d = this.proto(`${index}:${n}`, () => b.decor[n]!(this.kit));
        d.position.set(side * rand(3, i === 1 ? 7.5 : 4.4), 0, -(i + rand(0.2, 0.8)) * (SEG / 3));
        d.scale.setScalar(rand(0.85, 1.4));
        d.rotation.y = rand(-0.5, 0.5);
        seg.node.add(d);
        seg.decor.push(d);
      }
    }
  }

  private makeThing(kind: ThingKind): THREE.Object3D {
    const kit = this.kit;
    switch (kind) {
      case 'low':
        return this.proto('low', () => {
          const log = kit.part(new THREE.CylinderGeometry(0.24, 0.24, LANE * 0.86, 16), kit.toon(0xb5733a), 0.035);
          log.rotation.z = Math.PI / 2;
          const g = group(put(log, 0, 0.27, 0));
          for (const sx of [-1, 1]) {
            const end = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 16), kit.toon(0xf3d9a0));
            end.rotation.z = Math.PI / 2;
            g.add(put(end, sx * LANE * 0.445, 0.27, 0));
          }
          for (const x of [-0.25, 0.25]) {
            const band = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.255, 0.1, 16), kit.toon(0xffffff));
            band.rotation.z = Math.PI / 2;
            g.add(put(band, x, 0.27, 0));
          }
          return g;
        });
      case 'high':
        return this.proto('high', () => {
          const g = group(put(kit.block(kit.toon(0xff5d6c), LANE * 0.95, 0.62, 0.22, 0.06, 0.035), 0, 1.35, 0));
          for (let i = 0; i < 3; i++) {
            const s = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 0.23), kit.toon(0xffffff));
            s.rotation.z = 0.45;
            g.add(put(s, -0.36 + i * 0.36, 1.35, 0));
          }
          for (const sx of [-1, 1]) g.add(put(kit.stick(kit.toon(0x6e6597), 0.05, 1.25), sx * LANE * 0.44, 0.68, 0));
          return g;
        });
      case 'wall':
        return this.proto('wall', () => {
          const g = group();
          const wood = kit.toon(0xd9974e);
          for (const [x, y, s] of [[0, 0.5, 0.98], [0.02, 1.32, 0.62]] as const) {
            g.add(put(kit.block(wood, s, s, s, 0.06, 0.04), x, y, 0));
            for (const r of [0.785, -0.785]) {
              const p = new THREE.Mesh(new THREE.BoxGeometry(s * 1.12, 0.1, 0.03), kit.toon(0xb5733a));
              p.rotation.z = r;
              g.add(put(p, x, y, s / 2 + 0.006));
            }
          }
          return g;
        });
      case 'mover':
        return this.proto('mover', () => {
          const body = kit.toon(0x7b61ff);
          const g = group(put(kit.ball(body, 0.52, 0.5, 0.45, 0.04, 20), 0, 0.62, 0));
          for (let i = 0; i < 7; i++) {
            const a = (i / 7) * Math.PI * 2;
            const spike = kit.part(new THREE.ConeGeometry(0.13, 0.28, 10), kit.toon(0xffe066), 0.028);
            spike.position.set(Math.cos(a) * 0.55, 0.62 + Math.sin(a) * 0.53, 0);
            spike.rotation.z = a - Math.PI / 2;
            g.add(spike);
          }
          for (const sx of [-1, 1]) {
            g.add(put(kit.ball(kit.toon(0xffffff), 0.13, 0.15, 0.06, 0.02, 14), sx * 0.17, 0.7, 0.42));
            g.add(put(new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), kit.flat(0x241547)), sx * 0.15, 0.68, 0.48));
            const brow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.05), kit.flat(0x241547));
            brow.rotation.z = sx * 0.42;
            g.add(put(brow, sx * 0.17, 0.87, 0.45));
          }
          return g;
        });
      case 'shield':
        return this.proto('shield', () => group(kit.ball(kit.toon(0x5fd4ff), 0.32, 0.32, 0.32, 0.035, 18), put(kit.block(kit.toon(0xffffff), 0.12, 0.34, 0.06, 0.02, 0), 0, 0, 0.3), put(kit.block(kit.toon(0xffffff), 0.34, 0.12, 0.06, 0.02, 0), 0, 0, 0.3)));
      case 'magnet':
        return this.proto('magnet', () => {
          const arc = new THREE.TorusGeometry(0.24, 0.09, 10, 20, Math.PI);
          const g = group(put(kit.part(arc, kit.toon(0xff4d5e), 0.035, true), 0, 0.02, 0));
          for (const sx of [-1, 1]) {
            g.add(put(kit.part(new THREE.CylinderGeometry(0.09, 0.09, 0.16, 14), kit.toon(0xff4d5e), 0.035), sx * 0.24, -0.05, 0));
            g.add(put(kit.part(new THREE.CylinderGeometry(0.09, 0.09, 0.12, 14), kit.toon(0xffffff), 0.035), sx * 0.24, -0.18, 0));
          }
          return g;
        });
      case 'sparkle':
        return this.newSparkle();
    }
  }

  private spawn(kind: ThingKind, lane: number, z: number, y = 0) {
    const free = this.pool.get(kind);
    const node = free?.pop() ?? this.makeThing(kind);
    node.visible = true;
    const thing: Thing = { kind, node, x: (lane - 1) * LANE, y, z, phase: (kind === 'mover' ? this.rnd() : Math.random()) * 6, hit: false };
    node.position.set(thing.x, y, z);
    this.scene.add(node);
    this.things.push(thing);
  }

  private recycle(t: Thing) {
    t.node.removeFromParent();
    const list = this.pool.get(t.kind) ?? [];
    list.push(t.node);
    this.pool.set(t.kind, list);
  }

  protected line(lane: number, z: number, n = 4, arc = false) {
    for (let i = 0; i < n; i++) this.spawn('sparkle', lane, z - i * 1.15, arc ? 0.6 + Math.sin(((i + 0.5) / n) * Math.PI) * 1.15 : 0.6);
  }

  /** One row of the course. Every pattern leaves a way through. */
  protected row(z: number) {
    this.rows += 1;
    // Seeded per row, so one different roll can't shift the rest of a race's course.
    if (this.race) this.rnd = seededRandom(this.opts.seed! + this.rows * 7919);
    const rnd = this.rnd;
    const lanes: [number, number, number] = [0, 1, 2];
    for (let i = 2; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [lanes[i], lanes[j]] = [lanes[j]!, lanes[i]!];
    }
    const [a, b, free] = lanes;
    if (this.rows % 9 === 0) {
      this.spawn(rnd() < 0.5 && (this.race || !this.shield) ? 'shield' : 'magnet', free, z, 0.75);
      this.spawn('wall', a, z);
      return;
    }
    const hard = Math.min(1, this.dist / 700);
    const roll = rnd();
    if (this.rows <= 2) {
      this.spawn('wall', a, z);
      this.line(free, z + 1.5);
    } else if (roll < 0.2) {
      this.spawn('wall', a, z);
      this.spawn('wall', b, z);
      this.line(free, z + 1.7);
    } else if (roll < 0.38) {
      for (const l of lanes) this.spawn('low', l, z);
      this.line(free, z + 1.7, 4, true);
    } else if (roll < 0.54) {
      for (const l of lanes) this.spawn('high', l, z);
      if (rnd() < 0.5) this.line(free, z - 1.5, 3);
    } else if (roll < 0.74) {
      this.spawn('wall', a, z);
      this.spawn('low', b, z);
      this.spawn('high', free, z);
      if (rnd() < 0.6) this.line(b, z + 1.7, 4, true);
    } else if (roll < 0.74 + hard * 0.16) {
      this.spawn('mover', 1, z);
      this.line(a === 1 ? b : a, z - 2, 3);
    } else {
      this.spawn(rnd() < 0.5 ? 'low' : 'high', a, z);
      this.spawn('wall', b, z);
      this.line(free, z + 1.7, 5);
    }
  }

  swipe(dir: Swipe) {
    if (!this.running || this.ended) return;
    if (dir === 'left' || dir === 'right') {
      const next = Math.max(0, Math.min(2, this.lane + (dir === 'left' ? -1 : 1)));
      if (next !== this.lane) {
        this.lane = next;
        this.hooks.sfx('whoosh', 0.35);
      }
    } else if (dir === 'up') {
      if (this.y < 0.05) {
        this.vy = 8.6;
        this.slide = 0;
        this.hooks.sfx('tap', 0.6);
      }
    } else {
      this.slide = 0.72;
      if (this.y > 0.05) this.vy = -13;
      this.hooks.sfx('whoosh', 0.35);
    }
  }

  protected extraStatus(): Partial<GameStatus> {
    const g = this.ghost;
    return { hearts: this.hearts, ...(g ? { ghost: { name: g.name, gap: Math.round(g.dist - this.dist) } } : {}) };
  }

  /** The run's own score. */
  protected advance(move: number) {
    this.score += move;
  }
  protected pace() {
    return Math.min(21, 8 + this.dist * 0.0105);
  }
  /** The gap between rows keeps the same reaction time as the speed grows. */
  protected spacing() {
    return Math.max(9, this.speed * (1.35 - Math.min(0.35, this.dist / 4000)));
  }
  /** End of every step, for games built on this one. */
  protected after(_move: number) {}

  private crash(t: Thing) {
    t.hit = true;
    if (this.blockHit()) {
      this.safe = 1.2;
      return;
    }
    this.hearts -= 1;
    this.burst(new THREE.Vector3(this.x, this.y + 0.7, 0.3), 12, 4);
    this.anim.play('hurt');
    if (this.hearts <= 0) {
      this.anim.loop = 'sad';
      this.record(true);
      this.finish();
      return;
    }
    this.safe = 1.7;
    this.stumble = 0.6;
    this.hooks.sfx('error', 0.7);
    this.hooks.shout('אופס! 💛');
    this.pushStatus();
  }

  /** The camera leans after the pet so the side lanes stay on a narrow screen. */
  private follow(dt: number) {
    this.camera.position.x += (this.x * 0.5 - this.camera.position.x) * Math.min(1, dt * 8);
  }

  private record(last = false) {
    if (!this.race) return;
    if ((last || this.seconds >= (this.trace.length / 3) * GHOST_STEP) && this.trace.length < GHOST_MAX_SAMPLES * 3) {
      this.trace.push(Math.round(this.dist * 10), Math.round(this.x * 100), Math.round(this.y * 100));
    }
  }

  private chase(dt: number) {
    const g = this.ghost;
    if (!g) return;
    g.update(this.seconds, this.dist, dt);
    if (!this.passedGoal && this.dist > g.goal) {
      this.passedGoal = true;
      this.hooks.shout(`${g.name} מאחוריך! 🏆`);
      this.hooks.sfx('star4', 0.9);
      this.burst(new THREE.Vector3(this.x, 1, 0.2), 16, 4.5);
    }
  }

  protected still(dt: number) {
    this.follow(dt);
    this.x += ((this.lane - 1) * LANE - this.x) * Math.min(1, dt * 14);
    this.y = Math.max(0, this.y - dt * 6);
    this.pet.position.set(this.x, this.y, HERO_Z);
    this.pet.visible = true;
  }

  protected step(dt: number) {
    this.speed = this.pace();
    this.stumble = Math.max(0, this.stumble - dt);
    const v = this.speed * (this.stumble > 0 ? 0.45 : 1);
    const move = v * dt;
    this.dist += move;
    this.advance(move);
    this.safe = Math.max(0, this.safe - dt);

    // hero
    this.follow(dt);
    this.x += ((this.lane - 1) * LANE - this.x) * Math.min(1, dt * 14);
    this.vy -= 23 * dt;
    this.y = Math.max(0, this.y + this.vy * dt);
    if (this.y === 0 && this.vy < 0) this.vy = 0;
    this.slide = Math.max(0, this.slide - dt);
    const ducking = this.slide > 0 && this.y < 0.3;
    this.anim.loop = this.y > 0.05 ? 'air' : ducking ? 'slide' : 'run';
    this.anim.speed = 0.8 + this.speed / 24;
    this.pet.position.set(this.x, this.y, HERO_Z);
    this.pet.rotation.z = ((this.lane - 1) * LANE - this.x) * -0.22;
    this.pet.visible = this.safe <= 0 || Math.floor(this.safe * 12) % 2 === 0;

    // ground
    for (const s of this.segs) {
      s.z += move;
      if (s.z - SEG > 9) {
        s.z -= SEG * SEGS;
        this.dress(s, this.dist - s.z);
      }
      s.node.position.z = s.z;
    }
    const now = Math.floor(this.dist / BIOME_LENGTH);
    if (now !== this.biome) {
      this.biome = now;
      this.hooks.shout(BIOMES[now % BIOMES.length]!.name);
      this.hooks.sfx('star3', 0.7);
    }
    this.sky.lerp(new THREE.Color(BIOMES[now % BIOMES.length]!.sky), Math.min(1, dt * 1.5));
    (this.scene.fog as THREE.Fog).color.copy(this.sky);

    this.nextRow -= move;
    if (this.nextRow <= 0) {
      this.row(-56);
      this.nextRow = this.spacing();
    }

    const me = new THREE.Vector3(this.x, this.y + 0.6, HERO_Z);
    for (let i = this.things.length - 1; i >= 0; i--) {
      const t = this.things[i]!;
      t.z += move;
      const pickup = t.kind === 'sparkle' || t.kind === 'shield' || t.kind === 'magnet';
      if (t.kind === 'mover') t.x = Math.sin((this.race ? this.seconds : this.t) * 1.7 + t.phase) * LANE;
      if (t.kind === 'sparkle' && this.magnet > 0 && t.z > -7) {
        const k = Math.min(1, dt * 9);
        t.x += (this.x - t.x) * k;
        t.y += (me.y - t.y) * k;
      }
      t.node.position.set(t.x, t.y + (pickup ? Math.sin(this.t * 4 + t.phase) * 0.06 : 0), t.z);
      if (pickup) t.node.rotation.y = this.t * 3 + t.phase;

      if (!t.hit && Math.abs(t.z - HERO_Z) < (pickup ? 0.6 + move : 0.42 + move * 0.5)) {
        const near = Math.abs(t.x - this.x) < (pickup ? 0.75 : 0.74);
        if (pickup) {
          if (near && Math.abs(t.y - me.y) < 0.85) {
            t.hit = true;
            if (t.kind === 'sparkle') this.pickSparkle(t.node.position);
            else if (t.kind === 'shield') this.takeShield();
            else this.takeMagnet();
            this.things.splice(i, 1);
            this.recycle(t);
            continue;
          }
        } else if (near && this.safe <= 0) {
          const clear = t.kind === 'low' ? this.y > 0.38 : t.kind === 'high' ? ducking : false;
          if (!clear) {
            this.crash(t);
            if (this.ended) return;
          }
        }
      }
      if (t.z > 8) {
        this.things.splice(i, 1);
        this.recycle(t);
      }
    }
    this.after(move);
    this.record();
    this.chase(dt);
  }
}
