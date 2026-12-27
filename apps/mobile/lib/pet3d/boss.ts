import * as THREE from 'three';
import type { BossId, FamilyKid } from '@kidsapp/shared';
import { starGeometry } from '../toon3d';
import { PetAnimator } from './anim';
import { buildPet } from './characters';
import { INK, addLights, disposeTree, live, makeKit, type Kit } from './kit';

/** The weekly bosses: big, grumpy and more silly than scary. Feet on y = 0, about 2.4 high, facing +z. */
export interface BossRig {
  root: THREE.Group;
  /** Squashes, tilts and shakes. */
  body: THREE.Group;
  tick: (t: number) => void;
}

const put = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T => {
  o.position.set(x, y, z);
  return o;
};

function eye(kit: Kit, r: number, look = 0): THREE.Group {
  const g = new THREE.Group();
  g.add(kit.ball(kit.toon(0xffffff), r, r, r * 0.55, 0.026, 20));
  g.add(put(new THREE.Mesh(new THREE.SphereGeometry(r * 0.5, 16, 12), kit.flat(INK)), look, 0, r * 0.4));
  g.add(put(new THREE.Mesh(new THREE.SphereGeometry(r * 0.15, 8, 6), kit.flat(0xffffff)), look + r * 0.17, r * 0.2, r * 0.86));
  return g;
}
const brow = (kit: Kit, w: number, tilt: number, color: number = INK) => {
  const b = kit.block(kit.toon(color), w, w * 0.28, 0.1, 0.03, 0.02);
  b.rotation.z = tilt;
  return b;
};
/** A grin with teeth. */
function mouth(kit: Kit, w: number, h: number, teeth = 4): THREE.Group {
  const g = new THREE.Group();
  const s = new THREE.Shape();
  s.moveTo(-w / 2, h * 0.3);
  s.quadraticCurveTo(0, h * 0.55, w / 2, h * 0.3);
  s.quadraticCurveTo(w * 0.42, -h * 0.7, 0, -h * 0.7);
  s.quadraticCurveTo(-w * 0.42, -h * 0.7, -w / 2, h * 0.3);
  g.add(new THREE.Mesh(new THREE.ShapeGeometry(s, 14), kit.flat(0x3a1030)));
  const white = kit.flat(0xffffff);
  for (let i = 0; i < teeth; i++) {
    const x = (i - (teeth - 1) / 2) * ((w * 0.78) / teeth);
    const t = new THREE.Mesh(new THREE.ConeGeometry((w * 0.32) / teeth, h * 0.36, 4).scale(1, 1, 0.3), white);
    t.rotation.x = Math.PI;
    g.add(put(t, x, h * 0.24, 0.015));
  }
  return g;
}
const wobble = (body: THREE.Object3D, t: number, speed = 2.2, amount = 0.03) => {
  const k = Math.sin(t * speed) * amount;
  body.scale.set(1 - k, 1 + k, 1 - k);
};

const BUILD: Record<BossId, (kit: Kit) => BossRig> = {
  slime(kit) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    const green = kit.toon(0x6fd84e);
    const pts = [[0, 0], [1.02, 0.02], [1.12, 0.2], [0.98, 0.7], [0.84, 1.25], [0.56, 1.75], [0.2, 1.98], [0, 2.0]].map(([x, y]) => new THREE.Vector2(x, y));
    body.add(kit.part(new THREE.LatheGeometry(new THREE.SplineCurve(pts).getPoints(30), 36), green, 0.04));
    for (const [x, z, r] of [[-1.0, 0.35, 0.3], [0.95, 0.45, 0.34], [0.2, 0.95, 0.26]] as const) body.add(put(kit.ball(green, r, r * 0.45, r, 0.035, 18), x, 0.1, z));
    for (const [x, y, z, r] of [[-0.6, 0.6, 0.76, 0.1], [0.66, 0.42, 0.84, 0.13], [0.5, 1.42, 0.45, 0.08]] as const) body.add(put(new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), kit.toon(0xa6f07e)), x, y, z));
    body.add(put(eye(kit, 0.27, 0.03), -0.3, 1.27, 0.74), put(eye(kit, 0.21, -0.02), 0.33, 1.33, 0.73));
    body.add(put(brow(kit, 0.46, -0.35, 0x3b8a2a), -0.32, 1.61, 0.72), put(brow(kit, 0.4, 0.4, 0x3b8a2a), 0.35, 1.6, 0.72));
    const m = mouth(kit, 0.95, 0.5, 4);
    m.rotation.x = -0.12;
    body.add(put(m, 0, 0.72, 1.03));
    const drips = [-0.75, 0.78].map((x, i) => {
      const d = live(put(kit.ball(green, 0.13, 0.17, 0.12, 0.028, 14), x, 1.0, 0.45));
      d.userData.phase = i * 1.3;
      body.add(d);
      return d;
    });
    root.add(body);
    return {
      root,
      body,
      tick: (t) => {
        wobble(body, t, 2.6, 0.05);
        drips.forEach((d) => (d.position.y = 1.15 - (((t * 0.35 + (d.userData.phase as number)) % 1) * 0.95)));
      },
    };
  },

  cyclops(kit) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    const skin = kit.toon(0x7b61ff);
    body.add(put(kit.ball(skin, 0.95, 1.02, 0.85, 0.04, 32), 0, 1.18, 0));
    body.add(put(kit.ball(kit.toon(0xb3a2ff), 0.62, 0.5, 0.3, 0, 24), 0, 0.72, 0.66));
    for (const sx of [-1, 1]) {
      const horn = kit.part(new THREE.ConeGeometry(0.17, 0.52, 16), kit.toon(0xffe9a8), 0.03);
      horn.rotation.z = -sx * 0.5;
      body.add(put(horn, sx * 0.6, 2.12, 0));
      root.add(put(kit.ball(skin, 0.33, 0.2, 0.42, 0.034, 18), sx * 0.45, 0.17, 0.2));
    }
    const e = eye(kit, 0.46);
    e.children[1]!.position.y = -0.02;
    body.add(put(e, 0, 1.52, 0.72));
    const lid = live(put(brow(kit, 0.95, 0, 0x4a33c9), 0, 1.93, 0.86));
    body.add(lid);
    body.add(put(mouth(kit, 0.8, 0.36, 3), 0, 0.88, 0.93));
    const arms = [-1, 1].map((sx) => {
      const a = live(put(new THREE.Group(), sx * 0.88, 1.32, 0.05));
      a.add(put(kit.stick(skin, 0.15, 0.55, 0.035), sx * 0.2, -0.32, 0.05), put(kit.ball(skin, 0.23, 0.23, 0.23, 0.035, 16), sx * 0.24, -0.74, 0.1));
      a.userData.side = sx;
      body.add(a);
      return a;
    });
    root.add(body);
    return {
      root,
      body,
      tick: (t) => {
        wobble(body, t, 2, 0.02);
        lid.rotation.z = Math.sin(t * 1.3) * 0.12;
        lid.position.y = 1.93 - (Math.sin(t * 0.9) > 0.96 ? 0.25 : 0);
        arms.forEach((a) => (a.rotation.z = (a.userData.side as number) * (0.35 + Math.sin(t * 2 + (a.userData.side as number)) * 0.2)));
      },
    };
  },

  yeti(kit) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    const fur = kit.toon(0xeaf6ff);
    const blue = kit.toon(0x8fd6ff);
    body.add(put(kit.ball(fur, 0.98, 1.0, 0.82, 0.04, 30), 0, 1.08, 0));
    // tufts around the outline
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * Math.PI * 2;
      const tuft = kit.part(new THREE.ConeGeometry(0.2, 0.38, 8), fur, 0.034);
      tuft.position.set(Math.cos(a) * 0.93, 1.1 + Math.sin(a) * 0.95, -0.05);
      tuft.rotation.z = a - Math.PI / 2;
      body.add(tuft);
    }
    body.add(put(kit.ball(blue, 0.66, 0.6, 0.3, 0.025, 26), 0, 1.42, 0.62));
    for (const sx of [-1, 1]) {
      body.add(put(eye(kit, 0.16, -sx * 0.02), sx * 0.25, 1.55, 0.88));
      body.add(put(brow(kit, 0.36, sx * 0.4, 0xffffff), sx * 0.27, 1.8, 0.86));
      root.add(put(kit.ball(blue, 0.32, 0.19, 0.44, 0.034, 18), sx * 0.45, 0.17, 0.24));
      const horn = kit.part(new THREE.ConeGeometry(0.13, 0.46, 12), kit.toon(0x5a7fb8), 0.028);
      horn.rotation.z = -sx * 0.75;
      body.add(put(horn, sx * 0.72, 2.0, 0.05));
    }
    body.add(put(kit.ball(kit.toon(0x4a6fa8), 0.13, 0.09, 0.08, 0.02, 12), 0, 1.36, 0.93));
    const m = mouth(kit, 0.52, 0.28, 2);
    body.add(put(m, 0, 1.13, 0.925));
    const arms = [-1, 1].map((sx) => {
      const a = live(put(new THREE.Group(), sx * 0.88, 1.35, 0.1));
      a.add(put(kit.ball(fur, 0.24, 0.5, 0.24, 0.036, 18), sx * 0.16, -0.38, 0.05), put(kit.ball(blue, 0.2, 0.17, 0.2, 0.03, 14), sx * 0.2, -0.86, 0.1));
      a.userData.side = sx;
      body.add(a);
      return a;
    });
    root.add(body);
    return {
      root,
      body,
      tick: (t) => {
        wobble(body, t, 1.8, 0.022);
        arms.forEach((a) => (a.rotation.z = (a.userData.side as number) * (0.25 + Math.max(0, Math.sin(t * 1.6)) * 0.9)));
      },
    };
  },

  octo(kit) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    const pink = kit.toon(0xff6fb5);
    body.add(put(kit.ball(pink, 0.92, 0.95, 0.82, 0.04, 32), 0, 1.5, 0));
    for (const [x, y, z, r] of [[-0.45, 2.12, 0.42, 0.12], [0.5, 2.05, 0.45, 0.15], [0.1, 2.28, 0.4, 0.09]] as const) body.add(put(new THREE.Mesh(new THREE.SphereGeometry(r, 12, 9).scale(1, 0.8, 0.5), kit.toon(0xff9fd0)), x, y, z));
    for (const sx of [-1, 1]) {
      body.add(put(eye(kit, 0.24, -sx * 0.04), sx * 0.34, 1.62, 0.7));
      body.add(put(brow(kit, 0.44, sx * 0.42, 0xb8327c), sx * 0.36, 1.95, 0.7));
    }
    const o = kit.part(new THREE.TorusGeometry(0.15, 0.06, 10, 22), kit.toon(0xd94a92), 0.02, true);
    body.add(put(o, 0, 1.14, 0.78), put(new THREE.Mesh(new THREE.CircleGeometry(0.13, 18), kit.flat(0x3a1030)), 0, 1.14, 0.78));
    const legs: THREE.Group[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const leg = live(put(new THREE.Group(), Math.sin(a) * 0.5, 0.88, Math.cos(a) * 0.42));
      leg.rotation.y = a;
      const inner = new THREE.Group();
      const curve = new THREE.CatmullRomCurve3([[0, 0.05, 0], [0, -0.42, 0.18], [0, -0.74, 0.52], [0, -0.66, 0.88], [0, -0.42, 0.92]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
      for (let n = 0; n < 10; n++) {
        const b = kit.ball(pink, 0.19 - n * 0.011, undefined, undefined, 0.03, 12);
        b.position.copy(curve.getPoint(n / 9));
        inner.add(b);
      }
      leg.add(kit.bake(inner));
      leg.userData.phase = i;
      root.add(leg);
      legs.push(leg);
    }
    root.add(body);
    return {
      root,
      body,
      tick: (t) => {
        wobble(body, t, 2.4, 0.03);
        legs.forEach((l) => (l.rotation.x = Math.sin(t * 2.4 + (l.userData.phase as number) * 1.7) * 0.16));
      },
    };
  },

  volcano(kit) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    const rock = kit.toon(0x8a5a6a);
    const lava = kit.toon(0xff7a1f, { emissive: 0xff4a00, emissiveIntensity: 0.6 });
    const pts = [[0, 0], [1.12, 0], [1.05, 0.35], [0.82, 0.95], [0.6, 1.5], [0.5, 1.86], [0.36, 1.9], [0.3, 1.72], [0, 1.7]].map(([x, y]) => new THREE.Vector2(x, y));
    body.add(kit.part(new THREE.LatheGeometry(pts, 11), rock, 0.04));
    body.add(put(new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.05, 20), lava), 0, 1.8, 0));
    // lava running down the shoulders
    for (const [a, len] of [[-0.95, 0.8], [0.8, 0.62], [2.6, 0.7]] as const) {
      for (let i = 0; i < 6; i++) {
        const k = i / 5;
        const y = 1.9 - k * len;
        const r = 0.5 + (1.9 - y) * 0.39;
        body.add(put(kit.ball(lava, 0.14 + Math.sin(k * 3) * 0.02, 0.13, 0.09, i === 5 ? 0.02 : 0, 10), Math.sin(a) * r, y, Math.cos(a) * r));
      }
    }
    for (const sx of [-1, 1]) {
      body.add(put(eye(kit, 0.2, -sx * 0.03), sx * 0.27, 1.22, 0.7));
      body.add(put(brow(kit, 0.42, sx * 0.45, 0x4f2f42), sx * 0.29, 1.5, 0.66));
    }
    const m = mouth(kit, 0.85, 0.42, 4);
    m.rotation.x = -0.3;
    body.add(put(m, 0, 0.72, 0.96));
    const fists = [-1, 1].map((sx) => {
      const f = live(put(kit.part(new THREE.IcosahedronGeometry(0.28, 0), rock, 0.035), sx * 1.25, 0.65, 0.4));
      f.userData.side = sx;
      root.add(f);
      return f;
    });
    const puffs = Array.from({ length: 5 }, (_, i) => {
      const p = live(put(kit.ball(i % 2 ? kit.toon(0xffc23a, { emissive: 0xff8a00, emissiveIntensity: 0.5 }) : lava, 0.13, undefined, undefined, 0.022, 10), 0, 1.9, 0));
      root.add(p);
      return p;
    });
    root.add(body);
    return {
      root,
      body,
      tick: (t) => {
        wobble(body, t, 3, 0.02);
        fists.forEach((f) => {
          f.position.y = 0.65 + Math.sin(t * 2.4 + (f.userData.side as number) * 1.5) * 0.18;
          f.rotation.y = t * 0.6;
        });
        puffs.forEach((p, i) => {
          const k = (t * 0.7 + i / 5) % 1;
          const a = i * 2.4;
          p.position.set(Math.sin(a) * k * 0.95, 1.85 + Math.sin(k * Math.PI) * 0.85, Math.cos(a) * k * 0.6);
          p.scale.setScalar(1 - k * 0.6);
        });
      },
    };
  },

  shadow(kit) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    const dark = kit.toon(0x5a4a9c);
    const cloak = [[0, 2.25], [0.35, 2.18], [0.66, 1.88], [0.78, 1.45], [0.82, 0.9], [0.98, 0.35]].map(([x, y]) => new THREE.Vector2(x, y));
    body.add(kit.part(new THREE.LatheGeometry(new THREE.SplineCurve(cloak).getPoints(22).reverse(), 32), kit.toon(0x5a4a9c, { side: THREE.DoubleSide }), 0.04));
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const c = kit.part(new THREE.ConeGeometry(0.34, 0.5, 10), dark, 0.035);
      c.rotation.x = Math.PI;
      body.add(put(c, Math.sin(a) * 0.68, 0.22, Math.cos(a) * 0.68));
    }
    body.add(put(kit.ball(kit.toon(0x2a1f5c), 0.5, 0.5, 0.2, 0, 26), 0, 1.55, 0.6));
    const glow = kit.flat(0xffe066);
    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12).scale(0.13, 0.17, 0.06), glow);
      e.rotation.z = sx * 0.4;
      body.add(put(e, sx * 0.2, 1.62, 0.79));
    }
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.03, 8, 20, Math.PI), glow);
    smile.rotation.z = Math.PI;
    body.add(put(smile, 0, 1.4, 0.77));
    const tip = live(put(kit.part(new THREE.ConeGeometry(0.2, 0.62, 14), dark, 0.034), 0, 2.38, -0.05));
    body.add(tip);
    const hands = [-1, 1].map((sx) => {
      const h = live(put(kit.ball(dark, 0.2, 0.2, 0.18, 0.034, 16), sx * 1.12, 1.2, 0.35));
      h.userData.side = sx;
      root.add(h);
      return h;
    });
    root.add(body);
    return {
      root,
      body,
      tick: (t) => {
        body.position.y = 0.12 + Math.sin(t * 1.7) * 0.1;
        tip.rotation.z = Math.sin(t * 1.5) * 0.3;
        hands.forEach((h) => {
          const s = h.userData.side as number;
          h.position.set(s * (1.12 + Math.sin(t * 1.3) * 0.08), 1.2 + Math.sin(t * 2 + s) * 0.2, 0.35);
        });
      },
    };
  },
};

export function buildBoss(kit: Kit, id: BossId): BossRig {
  const rig = BUILD[id](kit);
  kit.bake(rig.body);
  return rig;
}

/** The boss with the family's pets in front of it. Beaten: it sits dizzy while the pets cheer. */
export class BossScene {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private kit = makeKit();
  private boss: BossRig | null = null;
  private pets: Array<{ node: THREE.Group; anim: PetAnimator }> = [];
  private stars = new THREE.Group();
  private key = '';
  private beaten = false;
  private t = 0;
  private hurt = 0;
  private cheerIn = 0;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(34, aspect, 0.1, 60);
    this.setAspect(aspect);
    addLights(this.scene);
    const island = new THREE.Group();
    island.add(put(this.kit.part(new THREE.CylinderGeometry(2.5, 2.2, 0.3, 40), this.kit.toon(0x8fdc7a)), 0, -0.16, 0.3));
    const under = this.kit.part(new THREE.ConeGeometry(2.2, 1.1, 12), this.kit.toon(0xa98a6a));
    under.rotation.x = Math.PI;
    island.add(put(under, 0, -0.85, 0.3));
    this.scene.add(this.kit.bake(island));
    const gold = this.kit.toon(0xffd23f, { emissive: 0xffa800, emissiveIntensity: 0.4 });
    for (let i = 0; i < 5; i++) {
      const s = new THREE.Mesh(starGeometry(0.15, 0.075, 0.03, { thickness: 0.015, size: 0.015, segments: 2 }), gold);
      s.position.set(Math.cos((i / 5) * Math.PI * 2) * 0.85, 0, Math.sin((i / 5) * Math.PI * 2) * 0.55);
      this.stars.add(s);
    }
    this.stars.visible = false;
    this.scene.add(this.stars);
  }

  setAspect(aspect: number) {
    this.camera.aspect = aspect;
    this.camera.position.set(0, 2.2, Math.max(7.6, 8.4 / Math.max(0.6, aspect)));
    this.camera.lookAt(0, 0.98, 0);
    this.camera.updateProjectionMatrix();
  }

  set(boss: BossId, beaten: boolean, kids: FamilyKid[]) {
    this.beaten = beaten;
    this.stars.visible = beaten;
    const key = JSON.stringify([boss, kids.map((k) => [k.char, k.stage, k.equipped])]);
    if (key === this.key) return;
    this.key = key;
    if (this.boss) {
      this.scene.remove(this.boss.root);
      disposeTree(this.boss.root);
    }
    this.boss = buildBoss(this.kit, boss);
    this.boss.root.position.z = -0.45;
    this.scene.add(this.boss.root);
    this.pets.forEach((p) => {
      this.scene.remove(p.node);
      disposeTree(p.node);
    });
    // up to four pets, two on each side
    const list = kids.slice(0, 4);
    this.pets = list.map((k, i) => {
      const rig = buildPet(this.kit, k);
      rig.root.scale.setScalar(1);
      const node = new THREE.Group();
      node.add(rig.root);
      const side = i % 2 ? 1 : -1;
      const row = Math.floor(i / 2);
      node.position.set(list.length === 1 ? -1.45 : side * (1.35 + row * 0.6), 0, 1.45 - row * 0.8);
      node.rotation.y = side * -0.75 + (side > 0 ? -0.3 : 0.3);
      node.scale.setScalar(0.52);
      this.scene.add(node);
      return { node, anim: new PetAnimator(rig) };
    });
  }

  /** A tap, or damage that just came in. */
  hit() {
    this.hurt = 0.5;
    this.pets.forEach((p) => p.anim.play('hop'));
  }

  update(dt: number) {
    this.t += dt;
    const b = this.boss;
    if (!b) return;
    b.tick(this.beaten ? this.t * 0.35 : this.t);
    this.hurt = Math.max(0, this.hurt - dt);
    const shake = this.hurt > 0 ? Math.sin(this.hurt * 46) * 0.14 * this.hurt * 2 : 0;
    b.root.position.x = shake;
    b.root.rotation.z = this.beaten ? Math.sin(this.t * 1.6) * 0.09 : shake * 0.6;
    b.root.rotation.y = this.beaten ? 0 : Math.sin(this.t * 0.5) * 0.16;
    b.root.scale.setScalar(this.beaten ? 0.86 : 1);
    this.stars.position.set(0, 2.25, -0.35);
    this.stars.rotation.y = this.t * 2;
    this.stars.children.forEach((s) => (s.rotation.y = -this.t * 2));
    if (this.beaten) {
      this.cheerIn -= dt;
      if (this.cheerIn <= 0) {
        this.cheerIn = 1.8;
        this.pets.forEach((p) => p.anim.play('cheer'));
      }
    }
    this.pets.forEach((p) => p.anim.update(dt));
  }
}
