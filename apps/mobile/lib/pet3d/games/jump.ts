import * as THREE from 'three';
import { PetGame, pick, rand, type GameOptions } from './base';

const HALF = 2.15;
const SIZE = 0.52;
const GRAVITY = 15;
const BOUNCE = 9.1;
/** World units → metres on the score. */
const METRES = 2;

type PadKind = 'cloud' | 'moving' | 'crumble' | 'spring';
interface Pad {
  kind: PadKind;
  node: THREE.Object3D;
  x: number;
  y: number;
  phase: number;
  gone: number;
  /** Half of the width the pet can land on. */
  half: number;
}
/** A grumpy storm cloud: bumping it knocks the pet down, landing on it pops it. */
interface Storm {
  node: THREE.Object3D;
  x: number;
  y: number;
  phase: number;
}
interface Pickup {
  kind: 'sparkle' | 'rocket' | 'shield';
  node: THREE.Object3D;
  x: number;
  y: number;
}

/** Sky colours by height, and what floats around there. */
const SKIES: Array<{ at: number; color: number; name: string }> = [
  { at: 0, color: 0x8fdcff, name: '' },
  { at: 90, color: 0x5aa8f5, name: 'מעל העננים!' },
  { at: 200, color: 0xff9f8a, name: 'שקיעה!' },
  { at: 330, color: 0x6a4fc8, name: 'כמעט בחלל!' },
  { at: 480, color: 0x231a55, name: 'אתם בחלל! 🚀' },
  { at: 800, color: 0x0f4a5e, name: 'גלקסיה חדשה!' },
  { at: 1100, color: 0x5a1f63, name: 'קצה היקום!' },
];

/** Endless jumper: the pet bounces by itself, the finger steers. */
export class JumpGame extends PetGame {
  private x = 0;
  private aim = 0;
  private y = 0;
  private vy = 0;
  private top = 0;
  private camY = 0;
  private built = 0;
  private rocket = 0;
  private zone = 0;
  private pads: Pad[] = [];
  private items: Pickup[] = [];
  private storms: Storm[] = [];
  private dizzy = 0;
  private far: THREE.Object3D[] = [];
  private protos = new Map<string, THREE.Object3D>();
  private lastSide = 0;

  constructor(opts: GameOptions) {
    super(opts);
    this.sky.setHex(SKIES[0]!.color);
    this.pet.scale.setScalar(SIZE);
    this.setAspect(opts.aspect);
    // home ground
    const grass = this.kit.bake(this.kit.part(new THREE.CylinderGeometry(3.4, 3, 0.7, 36), this.kit.toon(0x6fd36a), 0.04));
    grass.position.y = -0.37;
    this.scene.add(grass);
    this.pads.push({ kind: 'cloud', node: grass, x: 0, y: 0, phase: 0, gone: 0, half: 3.4 });
    for (let i = 0; i < 16; i++) {
      const s = this.proto(`far${i % 3}`, () => {
        const g = new THREE.Group();
        if (i % 3 === 0) g.add(this.kit.ball(this.kit.toon(0xff8fc8), 0.5, 0.5, 0.5, 0.03, 18));
        else if (i % 3 === 1) g.add(this.kit.ball(this.kit.toon(0xffe066), 0.16, 0.16, 0.16, 0, 10));
        else g.add(this.kit.ball(this.kit.toon(0xffffff), 0.08, 0.08, 0.08, 0, 8));
        return g;
      });
      s.position.set(rand(-6, 6), i * 2.2, -6 - (i % 3) * 1.4);
      this.scene.add(s);
      this.far.push(s);
    }
    this.fill();
    this.place(0);
  }

  setAspect(aspect: number) {
    super.setAspect(aspect);
    this.camera.fov = 46;
    // the whole width of the course is always in view
    const half = Math.tan(((this.camera.fov / 2) * Math.PI) / 180) * Math.min(1, aspect);
    this.camera.position.z = (HALF + 0.55) / half;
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

  private padNode(kind: PadKind) {
    return this.proto(kind, () => {
      const kit = this.kit;
      const g = new THREE.Group();
      const mat = kit.toon(kind === 'moving' ? 0x9be0ff : kind === 'crumble' ? 0xd8b48a : 0xffffff);
      for (const [x, y, r] of [[-0.42, -0.03, 0.2], [-0.14, 0, 0.26], [0.17, 0, 0.27], [0.44, -0.03, 0.2]] as const) {
        const b = kit.ball(mat, r, r * 0.72, r * 0.95, 0.03, 14);
        b.position.set(x, y - 0.16, 0);
        g.add(b);
      }
      if (kind === 'crumble') {
        for (const x of [-0.2, 0.12, 0.34]) {
          const crack = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.2, 0.02), kit.toon(0x8a6238));
          crack.position.set(x, -0.15, 0.26);
          crack.rotation.z = x * 3;
          g.add(crack);
        }
      }
      if (kind === 'spring') {
        for (let i = 0; i < 3; i++) {
          const ring = kit.part(new THREE.TorusGeometry(0.15, 0.035, 8, 18), kit.toon(0x9aa3c0), 0.016, true);
          ring.rotation.x = Math.PI / 2;
          ring.position.y = 0.05 + i * 0.08;
          g.add(ring);
        }
        const top = kit.part(new THREE.CylinderGeometry(0.24, 0.24, 0.07, 20), kit.toon(0xff4d5e), 0.026);
        top.position.y = 0.3;
        g.add(top);
      }
      return g;
    });
  }

  private itemNode(kind: Pickup['kind']) {
    if (kind === 'sparkle') return this.newSparkle();
    return this.proto(kind, () => {
      const kit = this.kit;
      const g = new THREE.Group();
      if (kind === 'shield') {
        g.add(kit.ball(kit.toon(0x5fd4ff), 0.26, 0.26, 0.26, 0.03, 16));
        return g;
      }
      g.add(kit.stick(kit.toon(0xffffff), 0.14, 0.26, 0.028));
      const nose = kit.part(new THREE.ConeGeometry(0.145, 0.24, 16), kit.toon(0xff4d5e), 0.028);
      nose.position.y = 0.32;
      g.add(nose);
      for (const sx of [-1, 1]) {
        const fin = kit.block(kit.toon(0xff4d5e), 0.12, 0.18, 0.05, 0.018, 0.02);
        fin.position.set(sx * 0.17, -0.2, 0);
        g.add(fin);
      }
      const win = kit.ball(kit.toon(0x5fd4ff), 0.065, 0.065, 0.03, 0.016, 12);
      win.position.set(0, 0.08, 0.14);
      g.add(win);
      return g;
    });
  }

  private stormNode() {
    return this.proto('storm', () => {
      const kit = this.kit;
      const g = new THREE.Group();
      const dark = kit.toon(0x5b5478);
      for (const [x, y, r] of [[-0.3, -0.04, 0.22], [0, 0.06, 0.3], [0.3, -0.04, 0.22]] as const) {
        const b = kit.ball(dark, r, r * 0.86, r, 0.03, 16);
        b.position.set(x, y, 0);
        g.add(b);
      }
      for (const sx of [-1, 1]) {
        const eye = kit.ball(kit.toon(0xffffff), 0.075, 0.085, 0.03, 0.014, 12);
        eye.position.set(sx * 0.12, 0.06, 0.29);
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), kit.flat(0x241547));
        pupil.position.set(sx * 0.1, 0.045, 0.325);
        const brow = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.04, 0.03), kit.flat(0x241547));
        brow.position.set(sx * 0.12, 0.16, 0.31);
        brow.rotation.z = sx * 0.45;
        g.add(eye, pupil, brow);
      }
      const bolt = new THREE.Shape();
      ([[0.05, 0.16], [-0.09, -0.02], [-0.01, -0.02], [-0.05, -0.18], [0.1, 0.03], [0.02, 0.03]] as const).forEach(([x, y], i) => (i ? bolt.lineTo(x, y) : bolt.moveTo(x, y)));
      bolt.closePath();
      for (const sx of [-1, 1]) {
        const b = kit.part(new THREE.ExtrudeGeometry(bolt, { depth: 0.05, bevelEnabled: false }), kit.toon(0xffe066, { emissive: 0xffb300, emissiveIntensity: 0.4 }), 0.018);
        b.position.set(sx * 0.2, -0.34, 0);
        g.add(b);
      }
      return g;
    });
  }

  private addPad(kind: PadKind, x: number, y: number) {
    const node = this.padNode(kind);
    // clouds shrink on the way up, down to two thirds at 1,200 m
    const size = 1 - Math.min(0.34, (y * METRES) / 3500);
    node.position.set(x, y, 0);
    node.scale.setScalar(size);
    this.scene.add(node);
    this.pads.push({ kind, node, x, y, phase: Math.random() * 6, gone: 0, half: 0.82 * size });
  }

  private addItem(kind: Pickup['kind'], x: number, y: number) {
    const node = this.itemNode(kind);
    node.position.set(x, y, 0);
    this.scene.add(node);
    this.items.push({ kind, node, x, y });
  }

  /** Build the course a little above the camera. The gap always stays within one bounce. */
  private fill() {
    while (this.built < this.camY + 13) {
      const hard = Math.min(1, (this.built * METRES) / 600);
      this.built += rand(1.05, 1.45 + hard * 0.95);
      // steps never jump the whole width, so there is always a next cloud in reach
      let x = this.lastSide + rand(-1.9, 1.9);
      if (Math.abs(x) > HALF - 0.4) x = this.lastSide - Math.sign(x) * rand(0.6, 1.8);
      x = Math.max(-HALF + 0.4, Math.min(HALF - 0.4, x));
      this.lastSide = x;
      const roll = Math.random();
      const kind: PadKind = roll < 0.09 ? 'spring' : roll < 0.12 + hard * 0.34 ? 'moving' : 'cloud';
      this.addPad(kind, x, this.built);
      // a crumbling extra on the side: a trap or a rescue
      if (Math.random() < 0.12 + hard * 0.25) this.addPad('crumble', x > 0 ? x - rand(1.4, 2) : x + rand(1.4, 2), this.built + rand(-0.3, 0.3));
      if (Math.random() < 0.42) this.addItem('sparkle', x + (kind === 'moving' ? 0 : rand(-0.3, 0.3)), this.built + rand(0.75, 1.2));
      const height = this.built * METRES;
      if (height > 120 && kind === 'cloud' && Math.random() < 0.05 + hard * 0.09) {
        const node = this.stormNode();
        const sx = x > 0 ? x - rand(1.5, 2.1) : x + rand(1.5, 2.1);
        this.scene.add(node);
        this.storms.push({ node, x: sx, y: this.built + rand(0.4, 0.9), phase: Math.random() * 6 });
      }
      const extra = Math.random();
      if (this.built > 14 && extra < 0.022) this.addItem('rocket', x, this.built + 0.75);
      else if (this.built > 10 && extra < 0.045 && !this.shield) this.addItem('shield', x, this.built + 0.8);
    }
  }

  drag(dx: number) {
    if (this.ended) return;
    this.aim = Math.max(-HALF, Math.min(HALF, this.aim + dx * HALF * 2.9));
  }

  private place(dt: number) {
    this.pet.position.set(this.x, this.y, 0.45);
    this.camera.position.x = 0;
    this.camera.position.y = this.camY + 1.6;
    this.camera.lookAt(0, this.camY + 1.35, 0);
    for (const f of this.far) if (f.position.y < this.camY - 9) f.position.set(rand(-6, 6), this.camY + rand(11, 15), f.position.z);
    void dt;
  }

  protected still(dt: number) {
    if (this.ended) {
      this.vy -= GRAVITY * dt;
      this.y += this.vy * dt;
      this.pet.rotation.z += dt * 5;
    }
    this.place(dt);
  }

  protected step(dt: number) {
    const before = this.y;
    this.x += (this.aim - this.x) * Math.min(1, dt * 13);
    if (this.rocket > 0) {
      this.rocket -= dt;
      this.vy = 15;
      if (Math.random() < 0.6) this.burst(new THREE.Vector3(this.x, this.y - 0.1, 0), 1, -2.5);
    } else {
      this.vy -= GRAVITY * dt;
    }
    this.y += this.vy * dt;
    this.anim.loop = 'air';
    this.pet.rotation.z = (this.x - this.aim) * 0.25;
    this.pet.rotation.y += ((this.aim - this.x) * 0.9 - this.pet.rotation.y) * Math.min(1, dt * 8);

    for (let i = this.pads.length - 1; i >= 0; i--) {
      const p = this.pads[i]!;
      if (p.kind === 'moving') p.x = Math.sin(this.t * 1.1 + p.phase) * (HALF - 0.45);
      if (p.gone > 0) {
        p.gone += dt;
        p.y -= dt * p.gone * 9;
      }
      p.node.position.x = p.x;
      p.node.position.y += (p.y - p.node.position.y) * (p.gone > 0 ? 1 : Math.min(1, dt * 12));
      if (this.vy < 0 && !p.gone && before >= p.y - 0.02 && this.y <= p.y + 0.04 && Math.abs(this.x - p.x) < p.half) {
        if (p.kind === 'crumble') {
          p.gone = 0.01;
          this.vy = BOUNCE * 0.92;
          this.hooks.sfx('tap', 0.5);
        } else if (p.kind === 'spring') {
          this.vy = BOUNCE * 1.65;
          this.hooks.sfx('star2', 0.8);
          this.anim.play('spin');
          this.hooks.haptic('tap');
        } else {
          this.vy = BOUNCE;
          this.hooks.sfx('tap', 0.4);
        }
        this.y = p.y;
        p.node.position.y = p.y - 0.14;
      }
      if (p.y < this.camY - 8) {
        p.node.removeFromParent();
        this.pads.splice(i, 1);
      }
    }

    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i]!;
      it.node.rotation.y = this.t * 3 + it.y;
      const cy = this.y + 0.5;
      const d = Math.hypot(it.x - this.x, it.y - cy);
      if (it.kind === 'sparkle' && this.magnet > 0 && d < 2.6) {
        it.x += (this.x - it.x) * Math.min(1, dt * 9);
        it.y += (cy - it.y) * Math.min(1, dt * 9);
      }
      it.node.position.set(it.x, it.y + Math.sin(this.t * 3 + it.x * 5) * 0.05, 0);
      let taken = false;
      if (d < 0.72) {
        taken = true;
        if (it.kind === 'sparkle') this.pickSparkle(it.node.position);
        else if (it.kind === 'shield') this.takeShield();
        else {
          this.rocket = 1.6;
          this.hooks.shout('רקטה! 🚀');
          this.hooks.sfx('star4');
        }
      }
      if (taken || it.y < this.camY - 8) {
        it.node.removeFromParent();
        this.items.splice(i, 1);
      }
    }

    this.dizzy = Math.max(0, this.dizzy - dt);
    for (let i = this.storms.length - 1; i >= 0; i--) {
      const s = this.storms[i]!;
      const sx = s.x + Math.sin(this.t * 1.4 + s.phase) * 0.35;
      s.node.position.set(sx, s.y + Math.sin(this.t * 2.2 + s.phase) * 0.08, 0.05);
      let gone = s.y < this.camY - 8;
      if (Math.abs(sx - this.x) < 0.62 && Math.abs(s.y - (this.y + 0.45)) < 0.62 && this.dizzy <= 0) {
        if (this.rocket > 0 || (this.vy < 0 && this.y > s.y - 0.05)) {
          gone = true;
          this.vy = Math.max(this.vy, BOUNCE * 1.15);
          this.score += 10;
          this.burst(s.node.position, 10, 3);
          this.hooks.shout('פוף! +10');
          this.hooks.sfx('star2', 0.8);
        } else if (this.blockHit()) {
          gone = true;
        } else {
          this.dizzy = 0.9;
          this.vy = Math.min(this.vy, -2.5);
          this.anim.play('hurt');
          this.hooks.haptic('tap');
          this.hooks.sfx('error', 0.6);
          this.burst(s.node.position, 6, 3);
        }
      }
      if (gone) {
        s.node.removeFromParent();
        this.storms.splice(i, 1);
      }
    }

    if (this.y > this.top) {
      this.score += (this.y - this.top) * METRES;
      this.top = this.y;
    }
    const goal = Math.max(this.camY, this.y - 0.9);
    this.camY += (goal - this.camY) * Math.min(1, dt * 7);
    this.fill();

    const height = this.top * METRES;
    let zone = 0;
    SKIES.forEach((s, i) => {
      if (height >= s.at) zone = i;
    });
    if (zone !== this.zone) {
      this.zone = zone;
      this.hooks.shout(SKIES[zone]!.name);
      this.hooks.sfx('star3', 0.7);
    }
    this.sky.lerp(new THREE.Color(SKIES[zone]!.color), Math.min(1, dt * 0.9));

    // Below the screen: the shield throws the pet back up once.
    if (this.y < this.camY - 4.4) {
      if (this.blockHit()) {
        this.vy = 17;
        this.y = this.camY - 4;
        this.x = this.aim = pick([-0.6, 0, 0.6]);
      } else {
        this.finish(0.8);
      }
    }
    this.place(dt);
  }
}
