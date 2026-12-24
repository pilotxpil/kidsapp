import * as THREE from 'three';
import { PET_CHAR_BY_ID, PET_ITEM_BY_ID, type PetCharId, type PetEquipped, type PetMood } from '@kidsapp/shared';
import { hullGeometry } from '../toon3d';
import { INK, live, shade, type Kit } from './kit';
import { buildCape, buildItem, type ItemAnchors } from './items';

/**
 * Piko and friends: chibi toys built from primitives, so nothing is downloaded and every colour,
 * hat and accessory fits every character. Feet stand on y = 0 and the face looks towards +z.
 */
export type FaceMood = 'happy' | 'open' | 'closed' | 'sad' | 'wow';

export interface Rig {
  root: THREE.Group;
  /** Squash, tilt and bounce happen here (pivot at the feet). */
  body: THREE.Group;
  /** Pivot at the neck. */
  head: THREE.Group;
  arms: THREE.Group[];
  legs: THREE.Group[];
  ears: THREE.Group[];
  wings: THREE.Group[];
  tail: THREE.Group | null;
  /** Small things with their own motion (propeller, flames, antennas). */
  extras: Array<(t: number, dt: number) => void>;
  height: number;
  /** Where the mouth is, for food to fly to. */
  mouth: THREE.Object3D;
  setFace: (mood: FaceMood) => void;
  /** 0 = open … 1 = shut. */
  blink: (k: number) => void;
}

export interface CharLook {
  char: PetCharId;
  stage: number;
  equipped?: PetEquipped;
}

const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T => {
  o.position.set(x, y, z);
  return o;
};

interface FaceSpec {
  /** Surface point of the face at (x, y), and which way it looks. */
  surf: (x: number, y: number) => { p: THREE.Vector3; n: THREE.Vector3 };
  eyeX: number;
  eyeY: number;
  eyeR: number;
  mouthY: number;
  mouthS?: number;
  cheeks?: boolean;
  /** Glowing robot-style features instead of ink. */
  glow?: number;
  iris?: number;
}

function buildFace(kit: Kit, parent: THREE.Group, s: FaceSpec) {
  const ink = kit.flat(s.glow ?? INK);
  const white = kit.flat(0xffffff);
  const place = (x: number, y: number, lift = 0) => {
    const { p, n } = s.surf(x, y);
    const g = live(new THREE.Group());
    g.position.copy(p).addScaledVector(n, lift);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    parent.add(g);
    return g;
  };
  const arc = (r: number, tube: number, up: boolean) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, 18, Math.PI), ink);
    m.rotation.z = up ? 0 : Math.PI;
    return m;
  };

  const open: THREE.Group[] = [];
  const shut: THREE.Group[] = [];
  const joy: THREE.Group[] = [];
  for (const sx of [-1, 1]) {
    const eye = place(sx * s.eyeX, s.eyeY);
    const o = new THREE.Group();
    const r = s.eyeR;
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), ink);
    pupil.scale.set(r, r * 1.28, r * 0.42);
    o.add(pupil);
    if (s.glow == null) {
      if (s.iris) {
        const iris = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), kit.flat(s.iris));
        iris.scale.set(r * 0.72, r * 0.72, r * 0.3);
        iris.position.set(0, -r * 0.42, r * 0.18);
        o.add(iris);
      }
      o.add(at(new THREE.Mesh(new THREE.SphereGeometry(r * 0.36, 10, 8), white), r * 0.3, r * 0.5, r * 0.32));
      o.add(at(new THREE.Mesh(new THREE.SphereGeometry(r * 0.17, 8, 6), white), -r * 0.34, -r * 0.42, r * 0.36));
    }
    eye.add(o);
    open.push(o);
    const c = new THREE.Group();
    c.add(at(arc(r * 0.95, r * 0.22, false), 0, r * 0.2, r * 0.2));
    eye.add(c);
    shut.push(c);
    const j = new THREE.Group();
    j.add(at(arc(r * 0.95, r * 0.24, true), 0, -r * 0.35, r * 0.2));
    eye.add(j);
    joy.push(j);
    if (s.cheeks !== false) {
      const cheek = place(sx * (s.eyeX + s.eyeR * 1.25), s.eyeY - s.eyeR * 1.75, 0.006);
      const blush = new THREE.Mesh(new THREE.CircleGeometry(s.eyeR * 0.78, 18), kit.flat(0xff7fa8, { transparent: true, opacity: 0.6, depthWrite: false }));
      blush.scale.y = 0.65;
      cheek.add(blush);
    }
  }

  const k = s.mouthS ?? 1;
  const mouth = place(0, s.mouthY, 0.004);
  const smile = arc(0.1 * k, 0.024 * k, false);
  smile.position.y = 0.04 * k;
  const sad = arc(0.085 * k, 0.024 * k, true);
  sad.position.y = -0.06 * k;
  const laugh = new THREE.Group();
  const half = new THREE.Shape();
  half.moveTo(-0.14 * k, 0.05 * k);
  half.lineTo(0.14 * k, 0.05 * k);
  half.bezierCurveTo(0.14 * k, -0.15 * k, -0.14 * k, -0.15 * k, -0.14 * k, 0.05 * k);
  laugh.add(new THREE.Mesh(new THREE.ExtrudeGeometry(half, { depth: 0.012, bevelEnabled: true, bevelSize: 0.018 * k, bevelThickness: 0.01, bevelSegments: 2 }), ink));
  if (s.glow == null) {
    const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.07 * k, 14, 10), kit.flat(0xff6f91));
    tongue.scale.set(1, 0.6, 0.3);
    tongue.position.set(0, -0.055 * k, 0.026);
    laugh.add(tongue);
  }
  const ooh = new THREE.Mesh(new THREE.SphereGeometry(0.06 * k, 14, 10), ink);
  ooh.scale.set(1, 1.25, 0.4);
  mouth.add(smile, sad, laugh, ooh);

  let mood: FaceMood = 'happy';
  let lid = 0;
  const apply = () => {
    const useJoy = mood === 'open';
    const useShut = mood === 'closed' || lid > 0.85;
    open.forEach((o) => {
      o.visible = !useJoy && !useShut;
      o.scale.y = 1 - Math.min(0.85, lid);
    });
    shut.forEach((o) => (o.visible = !useJoy && useShut));
    joy.forEach((o) => (o.visible = useJoy));
    smile.visible = mood === 'happy' || mood === 'closed';
    sad.visible = mood === 'sad';
    laugh.visible = mood === 'open';
    ooh.visible = mood === 'wow';
  };
  apply();
  return {
    mouth: mouth as THREE.Object3D,
    setFace: (m: FaceMood) => {
      if (m === mood) return;
      mood = m;
      apply();
    },
    blink: (v: number) => {
      if (Math.abs(v - lid) < 0.01) return;
      lid = v;
      apply();
    },
  };
}

interface Chibi {
  rig: Rig;
  main: THREE.MeshToonMaterial;
  pale: THREE.MeshToonMaterial;
  dark: THREE.MeshToonMaterial;
  headR: [number, number, number];
  anchors: ItemAnchors;
}

const HEAD_Y = 0.78;

function emptyRig(): Pick<Rig, 'root' | 'body' | 'head' | 'arms' | 'legs' | 'ears' | 'wings' | 'tail' | 'extras'> {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const head = at(new THREE.Group(), 0, HEAD_Y, 0);
  body.add(head);
  return { root, body, head, arms: [], legs: [], ears: [], wings: [], tail: null, extras: [] };
}

function limbs(kit: Kit, rig: Pick<Rig, 'body' | 'arms' | 'legs'>, arm: THREE.Material, foot: THREE.Material, o: { armX: number; armY: number; legX: number; hand?: THREE.Material }) {
  for (const sx of [-1, 1]) {
    const a = at(new THREE.Group(), sx * o.armX, o.armY, 0.02);
    const limb = kit.stick(arm, 0.085, 0.16);
    limb.position.y = -0.13;
    a.add(limb);
    if (o.hand) a.add(at(kit.ball(o.hand, 0.1), 0, -0.25, 0));
    a.rotation.z = sx * 0.55;
    a.userData.rest = sx * 0.55;
    rig.body.add(a);
    rig.arms.push(a);
    const l = at(new THREE.Group(), sx * o.legX, 0.24, 0);
    l.add(at(kit.stick(arm, 0.1, 0.06), 0, -0.08, 0));
    l.add(at(kit.ball(foot, 0.14, 0.095, 0.2), 0, -0.145, 0.05));
    rig.body.add(l);
    rig.legs.push(l);
  }
}

function chibi(kit: Kit, color: string, o: { headR?: [number, number, number]; bellyColor?: THREE.Color | number; foot?: THREE.Material; hand?: THREE.Material; face?: Partial<FaceSpec>; gloss?: boolean } = {}): Chibi {
  const main = kit.toon(color);
  const pale = kit.toon(o.bellyColor != null ? new THREE.Color(o.bellyColor).getHex() : shade(color, 0.62).getHex());
  const dark = kit.toon(shade(color, -0.22).getHex());
  const base = emptyRig();
  const headR = o.headR ?? [0.6, 0.53, 0.53];
  const [hx, hy, hz] = headR;
  const cy = hy * 0.86;

  // body + belly
  base.body.add(at(kit.ball(main, 0.37, 0.4, 0.33), 0, 0.5, 0));
  const belly = kit.ball(pale, 0.25, 0.28, 0.1, 0);
  base.body.add(at(belly, 0, 0.47, 0.255));
  limbs(kit, base, main, o.foot ?? main, { armX: 0.34, armY: 0.68, legX: 0.19, hand: o.hand });

  base.head.add(at(kit.ball(main, hx, hy, hz, 0.04, 32), 0, cy, 0));
  if (o.gloss !== false) {
    const shine = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), kit.flat(0xffffff, { transparent: true, opacity: 0.55 }));
    shine.scale.set(0.13, 0.06, 0.03);
    const n = new THREE.Vector3(-0.5, 0.66, 0.56).normalize();
    shine.position.set(n.x * hx, cy + n.y * hy, n.z * hz);
    shine.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    shine.rotateZ(0.5);
    base.head.add(shine);
  }

  const surf: FaceSpec['surf'] = (x, y) => {
    const dy = y - cy;
    const z = hz * Math.sqrt(Math.max(0.05, 1 - (x / hx) ** 2 - (dy / hy) ** 2));
    return { p: new THREE.Vector3(x, y, z), n: new THREE.Vector3(x / hx ** 2, dy / hy ** 2, z / hz ** 2).normalize() };
  };
  const spec: FaceSpec = { surf, eyeX: 0.24, eyeY: cy - 0.03, eyeR: 0.122, mouthY: cy - 0.22, ...o.face };
  const face = buildFace(kit, base.head, spec);
  const anchors: ItemAnchors = {
    hat: { y: cy + hy * 0.86, z: 0, s: 1, tilt: 0 },
    eyes: { x: spec.eyeX, y: spec.eyeY, z: surf(spec.eyeX, spec.eyeY).p.z, r: spec.eyeR },
    ears: { x: hx, y: cy + 0.02 , top: cy + hy },
    neck: { y: 0.8, r: 0.3, z: 0.3 },
    chest: { y: 0.55, z: 0.33 },
    back: { y: 0.6, z: -0.3 },
  };
  return { rig: { ...base, ...face, height: HEAD_Y + cy + hy }, main, pale, dark, headR, anchors };
}

/** A tail or mane: beads along a curve, thick to thin. */
function beads(kit: Kit, mats: THREE.Material[], points: Array<[number, number, number]>, r0: number, r1: number, count: number) {
  const g = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  for (let i = 0; i < count; i++) {
    const k = i / (count - 1);
    const b = kit.ball(mats[i % mats.length]!, r0 + (r1 - r0) * k, undefined, undefined, 0.03, 14);
    b.position.copy(curve.getPoint(k));
    g.add(b);
  }
  return g;
}

function tube(kit: Kit, mat: THREE.Material, points: Array<[number, number, number]>, r: number, outline = 0.03) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const g = kit.part(new THREE.TubeGeometry(curve, 18, r, 10, false), mat, outline, true);
  const end = kit.ball(mat, r, r, r, outline, 12);
  end.position.copy(curve.getPoint(1));
  g.add(end);
  return g;
}

function cone(kit: Kit, mat: THREE.Material, r: number, h: number, seg = 18, outline = 0.03) {
  // A lathe with a rounded tip reads softer than a sharp cone.
  const pts = [new THREE.Vector2(0.0001, -h / 2), new THREE.Vector2(r, -h / 2), new THREE.Vector2(r * 0.72, -h * 0.12), new THREE.Vector2(r * 0.4, h * 0.24), new THREE.Vector2(r * 0.16, h * 0.45), new THREE.Vector2(0.0001, h / 2)];
  return kit.part(new THREE.LatheGeometry(pts, seg), mat, outline);
}

function wingShape(kit: Kit, mat: THREE.Material, s: number) {
  const w = new THREE.Shape();
  w.moveTo(0, 0);
  w.bezierCurveTo(0.12, 0.34, 0.42, 0.52, 0.72, 0.5);
  w.bezierCurveTo(0.62, 0.38, 0.62, 0.28, 0.66, 0.16);
  w.bezierCurveTo(0.52, 0.18, 0.44, 0.12, 0.42, -0.02);
  w.bezierCurveTo(0.3, 0.04, 0.18, -0.02, 0.14, -0.12);
  w.lineTo(0, 0);
  const geo = new THREE.ExtrudeGeometry(w, { depth: 0.03, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2, curveSegments: 8 });
  geo.scale(s, s, s);
  return kit.part(geo, mat, 0.025);
}

/** A plump star with rounded tips, like the 2D Piko. */
function plumpStar(): THREE.BufferGeometry {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 === 0 ? 1.02 : 0.62;
    const a = (i * Math.PI) / 5 + Math.PI / 2;
    return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r);
  });
  const shape = new THREE.Shape();
  pts.forEach((p, i) => {
    const cut = i % 2 === 0 ? 0.42 : 0.3;
    const from = p.clone().lerp(pts[(i + 9) % 10]!, cut);
    const to = p.clone().lerp(pts[(i + 1) % 10]!, cut);
    if (i === 0) shape.moveTo(from.x, from.y);
    else shape.lineTo(from.x, from.y);
    shape.quadraticCurveTo(p.x, p.y, to.x, to.y);
  });
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.3, bevelSize: 0.22, bevelSegments: 8, curveSegments: 7 });
  g.center();
  g.deleteAttribute('uv');
  return hullGeometry(g);
}

const RAINBOW = [0xff5d6c, 0xff9f45, 0xffd84a, 0x5fd68a, 0x4fb6ff, 0x9b7bff];

const BUILDERS: Record<PetCharId, (kit: Kit, color: string) => { rig: Rig; anchors: ItemAnchors }> = {
  star(kit, color) {
    const base = emptyRig();
    const main = kit.toon(color, { emissive: 0x6a4000, emissiveIntensity: 0.12 });
    const S = 0.74;
    const geo = plumpStar();
    geo.scale(S, S, S);
    base.head.position.y = 0.2;
    const cy = 0.72;
    base.head.add(at(kit.part(geo, main, 0.045, true), 0, cy, 0));
    const shine = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.14, 4, 8), kit.flat(0xffffff, { transparent: true, opacity: 0.7 }));
    shine.scale.z = 0.3;
    shine.position.set(-0.3, cy + 0.27, 0.26);
    shine.rotation.z = -1.05;
    base.head.add(shine);
    const shoe = kit.toon(0xff6a4d);
    for (const sx of [-1, 1]) {
      const l = at(new THREE.Group(), sx * 0.27, 0.24, 0);
      l.add(at(kit.stick(main, 0.09, 0.1), 0, -0.05, 0));
      l.add(at(kit.ball(shoe, 0.15, 0.105, 0.21), 0, -0.135, 0.05));
      base.body.add(l);
      base.legs.push(l);
      const a = at(new THREE.Group(), sx * 0.68, cy + 0.28, 0.1);
      a.add(at(kit.ball(kit.toon(0xffffff), 0.12), sx * 0.12, -0.16, 0.06));
      a.userData.rest = 0;
      base.body.add(a);
      base.arms.push(a);
    }
    const z = 0.265;
    const face = buildFace(kit, base.head, {
      surf: (x, y) => ({ p: new THREE.Vector3(x, y, z), n: new THREE.Vector3(0, 0, 1) }),
      eyeX: 0.2,
      eyeY: cy + 0.07,
      eyeR: 0.11,
      mouthY: cy - 0.13,
      mouthS: 1.15,
    });
    return {
      rig: { ...base, ...face, height: 1.78 },
      anchors: {
        hat: { y: cy + 0.6, z: 0, s: 0.92, tilt: 0 },
        eyes: { x: 0.2, y: cy + 0.07, z, r: 0.105 },
        ears: { x: 0.42, y: cy + 0.32, top: cy + 0.74 },
        neck: { y: cy - 0.19, r: 0.42, z: 0.26, flat: true },
        chest: { y: cy - 0.3, z: 0.27 },
        back: { y: cy + 0.18, z: -0.26 },
      },
    };
  },

  cat(kit, color) {
    const c = chibi(kit, color, { foot: kit.toon(0xffffff), hand: kit.toon(0xffffff), bellyColor: 0xffe9cf, face: { iris: 0x3fae5a } });
    const { rig, main, pale, dark } = c;
    const pink = kit.toon(0xff9db8);
    for (const sx of [-1, 1]) {
      const ear = at(new THREE.Group(), sx * 0.34, 0.86, 0);
      ear.add(at(cone(kit, main, 0.2, 0.36, 4), 0, 0.1, 0));
      ear.add(at(cone(kit, pink, 0.12, 0.24, 4, 0), 0, 0.075, 0.075));
      ear.rotation.z = -sx * 0.32;
      ear.userData.rest = -sx * 0.32;
      rig.head.add(ear);
      rig.ears.push(ear);
      for (const dy of [0, 0.075]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.3, 6), kit.flat(INK));
        w.position.set(sx * 0.53, 0.28 + dy, 0.38);
        w.rotation.set(0, sx * 0.7, Math.PI / 2 + sx * (dy ? 0.14 : -0.1));
        rig.head.add(w);
      }
      rig.head.add(at(kit.ball(pale, 0.115, 0.085, 0.07, 0), sx * 0.085, 0.255, 0.465));
    }
    rig.head.add(at(kit.ball(pink, 0.045, 0.032, 0.03, 0.012, 12), 0, 0.31, 0.53));
    for (const [x, w] of [[0, 0.17], [-0.14, 0.12], [0.14, 0.12]] as const) {
      const s = kit.ball(dark, 0.035, w * 0.6, 0.03, 0, 10);
      const n = new THREE.Vector3(x / 0.6, 0.86, 0.5).normalize();
      s.position.set(n.x * 0.6, 0.456 + n.y * 0.53, n.z * 0.53);
      s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
      rig.head.add(s);
    }
    rig.tail = at(new THREE.Group(), 0, 0.34, -0.28);
    rig.tail.add(tube(kit, main, [[0, 0, 0], [0.06, 0.02, -0.26], [0.2, 0.2, -0.42], [0.16, 0.5, -0.44], [0.3, 0.68, -0.42]], 0.075));
    rig.tail.add(at(kit.ball(pale, 0.095), 0.3, 0.7, -0.42));
    rig.body.add(rig.tail);
    return c;
  },

  bunny(kit, color) {
    const white = kit.toon(0xffffff);
    const c = chibi(kit, color, { foot: white, hand: white, bellyColor: 0xffffff, face: { iris: 0xd0588f } });
    const { rig, main } = c;
    const pink = kit.toon(0xffa9c9);
    for (const sx of [-1, 1]) {
      const ear = at(new THREE.Group(), sx * 0.2, 0.9, -0.04);
      const outer = new THREE.CapsuleGeometry(0.125, 0.42, 8, 16);
      outer.scale(1, 1, 0.62);
      ear.add(at(kit.part(outer, main, 0.035, true), 0, 0.3, 0));
      const inner = new THREE.CapsuleGeometry(0.066, 0.34, 6, 12);
      inner.scale(1, 1, 0.4);
      ear.add(at(new THREE.Mesh(inner, pink), 0, 0.29, 0.062));
      ear.rotation.z = -sx * 0.17;
      ear.userData.rest = -sx * 0.17;
      rig.head.add(ear);
      rig.ears.push(ear);
      rig.head.add(at(kit.ball(white, 0.1, 0.078, 0.07, 0), sx * 0.078, 0.255, 0.47));
    }
    rig.head.add(at(kit.ball(pink, 0.045, 0.034, 0.03, 0.012, 12), 0, 0.315, 0.53));
    const teeth = kit.block(kit.toon(0xffffff), 0.085, 0.085, 0.035, 0.014, 0.012);
    rig.head.add(at(teeth, 0, 0.168, 0.478));
    rig.tail = at(new THREE.Group(), 0, 0.38, -0.34);
    rig.tail.add(kit.ball(white, 0.15));
    rig.body.add(rig.tail);
    c.anchors.hat = { y: 0.9, z: 0.16, s: 0.7, tilt: 0.12 };
    return c;
  },

  dino(kit, color) {
    const c = chibi(kit, color, { headR: [0.58, 0.5, 0.56], bellyColor: 0xfff0b8, face: { eyeX: 0.27, eyeY: 0.53, eyeR: 0.115, mouthY: 0.16, mouthS: 1.15, iris: 0xe08a1e } });
    const { rig, main, dark } = c;
    rig.head.add(at(kit.ball(main, 0.36, 0.23, 0.3, 0.035), 0, 0.27, 0.34));
    // the mouth sits on the snout
    rig.mouth.position.set(0, 0.2, 0.645);
    rig.mouth.quaternion.identity();
    for (const sx of [-1, 1]) rig.head.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), kit.flat(INK)), sx * 0.09, 0.36, 0.6));
    const spike = kit.toon(0xff9f45);
    for (const [y, z, s, rx] of [[0.93, 0.02, 0.8, -0.1], [0.84, -0.3, 1, -0.75], [0.55, -0.52, 0.95, -1.35]] as const) {
      const sp = cone(kit, spike, 0.12 * s, 0.26 * s, 12);
      sp.position.set(0, y, z);
      sp.rotation.x = rx;
      rig.head.add(sp);
    }
    rig.body.add(at(cone(kit, spike, 0.1, 0.2, 12), 0, 0.62, -0.36));
    rig.body.children[rig.body.children.length - 1]!.rotation.x = -1.4;
    for (const [x, y] of [[-0.36, 0.72], [0.4, 0.66], [0.3, 0.8]] as const) {
      const n = new THREE.Vector3(x / 0.58, (y - 0.43) / 0.5, 0.42).normalize();
      const spot = kit.ball(dark, 0.07, 0.07, 0.02, 0, 12);
      spot.position.set(n.x * 0.58, 0.43 + n.y * 0.5, n.z * 0.56);
      spot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
      rig.head.add(spot);
    }
    rig.tail = at(new THREE.Group(), 0, 0.34, -0.2);
    rig.tail.add(beads(kit, [main], [[0, 0, 0], [0, -0.06, -0.26], [0, -0.05, -0.5], [0, 0.08, -0.74]], 0.24, 0.07, 8));
    rig.tail.add(at(cone(kit, spike, 0.07, 0.15, 10), 0, 0.2, -0.36));
    rig.body.add(rig.tail);
    c.anchors.hat = { y: 0.88, z: 0.02, s: 0.95, tilt: 0 };
    return c;
  },

  robot(kit, color) {
    const base = emptyRig();
    const main = kit.toon(color);
    const metal = kit.toon(0xe9eef8);
    const dark = kit.toon(0x2b2f55);
    const accent = kit.toon(0xff8a3d);
    base.body.add(at(kit.block(main, 0.66, 0.56, 0.5, 0.12), 0, 0.5, 0));
    base.body.add(at(kit.block(metal, 0.36, 0.26, 0.06, 0.025, 0.018), 0, 0.5, 0.25));
    const lights: THREE.Mesh[] = [];
    [0xff5d6c, 0xffd84a, 0x4fe08a].forEach((col, i) => {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), kit.flat(col));
      base.body.add(live(at(l, (i - 1) * 0.1, 0.5, 0.29)));
      lights.push(l);
    });
    limbs(kit, base, metal, dark, { armX: 0.38, armY: 0.68, legX: 0.19, hand: accent });
    const cy = 0.46;
    base.head.add(at(kit.block(main, 1.12, 0.86, 0.82, 0.2, 0.04), 0, cy, 0));
    base.head.add(at(kit.block(dark, 0.86, 0.56, 0.1, 0.045, 0.02), 0, cy, 0.4));
    const shine = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.12, 4, 8), kit.flat(0xffffff, { transparent: true, opacity: 0.5 }));
    shine.rotation.z = -0.8;
    base.head.add(at(shine, -0.31, cy + 0.16, 0.46));
    for (const sx of [-1, 1]) {
      const bolt = kit.part(new THREE.CylinderGeometry(0.15, 0.15, 0.12, 18), accent, 0.03);
      bolt.rotation.z = Math.PI / 2;
      base.head.add(at(bolt, sx * 0.6, cy, 0));
    }
    const antenna = at(new THREE.Group(), 0, cy + 0.42, 0);
    antenna.add(at(kit.stick(metal, 0.025, 0.2, 0.02), 0, 0.12, 0));
    const bulb = kit.ball(kit.toon(0xff5d6c, { emissive: 0xff2a4a, emissiveIntensity: 0.5 }), 0.09);
    antenna.add(live(at(bulb, 0, 0.3, 0)));
    base.head.add(antenna);
    base.ears.push(antenna);
    antenna.userData.rest = 0;
    base.extras.push((t) => {
      lights.forEach((l, i) => l.scale.setScalar(0.75 + 0.45 * Math.max(0, Math.sin(t * 3 - i * 1.4))));
      bulb.scale.setScalar(1 + 0.14 * Math.sin(t * 4));
    });
    const face = buildFace(kit, base.head, {
      surf: (x, y) => ({ p: new THREE.Vector3(x, y, 0.45), n: new THREE.Vector3(0, 0, 1) }),
      eyeX: 0.21,
      eyeY: cy + 0.05,
      eyeR: 0.095,
      mouthY: cy - 0.15,
      cheeks: false,
      glow: 0x7af5ff,
    });
    return {
      rig: { ...base, ...face, height: 1.72 },
      anchors: {
        hat: { y: cy + 0.4, z: 0, s: 1, tilt: 0 },
        eyes: { x: 0.21, y: cy + 0.05, z: 0.47, r: 0.105 },
        ears: { x: 0.62, y: cy, top: cy + 0.44 },
        neck: { y: 0.79, r: 0.3, z: 0.3 },
        chest: { y: 0.56, z: 0.32 },
        back: { y: 0.6, z: -0.32 },
      },
    };
  },

  dragon(kit, color) {
    const c = chibi(kit, color, { bellyColor: 0xffd98a, face: { iris: 0xffb52e, eyeY: 0.5, mouthY: 0.18, mouthS: 1.05 } });
    const { rig, main, dark } = c;
    const horn = kit.toon(0xfff2d0);
    const web = kit.toon(0xffa94d);
    rig.head.add(at(kit.ball(main, 0.29, 0.19, 0.22, 0.035), 0, 0.27, 0.4));
    rig.mouth.position.set(0, 0.21, 0.622);
    rig.mouth.quaternion.identity();
    for (const sx of [-1, 1]) {
      rig.head.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), kit.flat(INK)), sx * 0.085, 0.34, 0.6));
      const h = cone(kit, horn, 0.1, 0.36, 14);
      h.position.set(sx * 0.3, 0.98, -0.08);
      h.rotation.set(-0.35, 0, -sx * 0.4);
      rig.head.add(h);
      const ear = at(new THREE.Group(), sx * 0.56, 0.58, -0.02);
      const fin = cone(kit, web, 0.12, 0.3, 4);
      fin.rotation.z = -sx * 1.15;
      fin.position.x = sx * 0.1;
      ear.add(fin);
      ear.userData.rest = 0;
      rig.head.add(ear);
      rig.ears.push(ear);
      const wing = at(new THREE.Group(), sx * 0.2, 0.62, -0.26);
      const w = wingShape(kit, web, 1.05);
      if (sx < 0) w.rotation.y = Math.PI;
      wing.add(w);
      wing.rotation.y = sx * 0.35;
      wing.userData = { rest: sx * 0.35, side: sx };
      rig.body.add(wing);
      rig.wings.push(wing);
    }
    for (const [y, z, s, rx] of [[0.95, -0.1, 0.8, -0.35], [0.74, -0.42, 0.9, -1]] as const) {
      const sp = cone(kit, dark, 0.09 * s, 0.22 * s, 10);
      sp.position.set(0, y, z);
      sp.rotation.x = rx;
      rig.head.add(sp);
    }
    rig.tail = at(new THREE.Group(), 0, 0.32, -0.24);
    rig.tail.add(tube(kit, main, [[0, 0, 0], [0.05, -0.08, -0.26], [0.22, 0, -0.5], [0.34, 0.24, -0.56]], 0.095));
    const tip = cone(kit, web, 0.15, 0.26, 4);
    tip.position.set(0.37, 0.4, -0.56);
    tip.rotation.z = -0.15;
    rig.tail.add(tip);
    rig.body.add(rig.tail);
    c.anchors.hat = { y: 0.9, z: 0.08, s: 0.8, tilt: 0.06 };
    return c;
  },

  unicorn(kit, color) {
    const c = chibi(kit, color, { bellyColor: 0xffffff, foot: kit.toon(0xc79bff), face: { iris: 0x8a5cff, eyeY: 0.46, mouthY: 0.17 } });
    const { rig, main } = c;
    const mats = RAINBOW.map((r) => kit.toon(r));
    rig.head.add(at(kit.ball(kit.toon(0xffd9ea), 0.27, 0.17, 0.16, 0.03), 0, 0.24, 0.43));
    rig.mouth.position.set(0, 0.2, 0.592);
    rig.mouth.quaternion.identity();
    for (const sx of [-1, 1]) rig.head.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), kit.flat(0xc06a94)), sx * 0.08, 0.3, 0.582));
    const horn = new THREE.Group();
    const gold = kit.toon(0xffcf3f, { emissive: 0xffa000, emissiveIntensity: 0.25 });
    horn.add(cone(kit, gold, 0.095, 0.5, 16));
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.075 - i * 0.021, 0.013, 6, 18), kit.toon(0xfff1b0));
      ring.rotation.x = Math.PI / 2 + 0.25;
      ring.position.y = -0.14 + i * 0.13;
      horn.add(ring);
    }
    horn.position.set(0, 1.12, 0.26);
    horn.rotation.x = 0.34;
    rig.head.add(horn);
    for (const sx of [-1, 1]) {
      const ear = at(new THREE.Group(), sx * 0.36, 0.86, 0);
      ear.add(at(cone(kit, main, 0.12, 0.3, 12), 0, 0.1, 0));
      ear.add(at(cone(kit, kit.toon(0xffb3d3), 0.065, 0.18, 10, 0), 0, 0.075, 0.065));
      ear.rotation.z = -sx * 0.35;
      ear.userData.rest = -sx * 0.35;
      rig.head.add(ear);
      rig.ears.push(ear);
    }
    rig.head.add(beads(kit, mats, [[0.06, 0.98, 0.2], [0, 1.02, -0.08], [0.02, 0.86, -0.42], [0, 0.5, -0.58], [0, 0.12, -0.56], [0.02, -0.14, -0.46]], 0.15, 0.13, 12));
    rig.head.add(beads(kit, [mats[4]!, mats[5]!, mats[0]!], [[0.16, 0.95, 0.24], [0.32, 0.86, 0.34], [0.42, 0.7, 0.34]], 0.1, 0.06, 4));
    rig.tail = at(new THREE.Group(), 0, 0.42, -0.3);
    rig.tail.add(beads(kit, mats, [[0, 0, 0], [0.04, 0.12, -0.2], [0.12, 0.02, -0.4], [0.16, -0.18, -0.46]], 0.11, 0.075, 8));
    rig.body.add(rig.tail);
    c.anchors.hat = { y: 0.9, z: -0.14, s: 0.78, tilt: -0.18 };
    return c;
  },

  alien(kit, color) {
    const c = chibi(kit, color, { headR: [0.66, 0.52, 0.52], bellyColor: 0xd6fff0, face: { eyeX: 0.3, eyeR: 0.115, eyeY: 0.38, mouthY: 0.17, iris: 0x7b4dff } });
    const { rig, main, dark } = c;
    // the third eye
    const eye = at(new THREE.Group(), 0, 0.63, 0.47);
    eye.rotation.x = -0.36;
    eye.add(kit.ball(kit.toon(0xffffff), 0.155, 0.155, 0.07, 0.025));
    const pupil = live(at(new THREE.Group(), 0, 0, 0.055));
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 12), kit.flat(INK));
    ball.scale.z = 0.4;
    pupil.add(ball, at(new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), kit.flat(0xffffff)), 0.03, 0.035, 0.03));
    eye.add(pupil);
    rig.head.add(eye);
    rig.extras.push((t) => pupil.position.set(Math.sin(t * 0.9) * 0.045, Math.sin(t * 1.4) * 0.03, 0.055));
    for (const sx of [-1, 1]) {
      const ant = at(new THREE.Group(), sx * 0.3, 0.88, -0.02);
      ant.add(tube(kit, main, [[0, 0, 0], [sx * 0.05, 0.18, 0], [sx * 0.16, 0.32, 0.03]], 0.035, 0.022));
      const glow = kit.ball(kit.toon(0xffe04a, { emissive: 0xffc000, emissiveIntensity: 0.5 }), 0.095);
      ant.add(at(glow, sx * 0.17, 0.39, 0.03));
      ant.userData.rest = 0;
      rig.head.add(ant);
      rig.ears.push(ant);
      for (const [x, y, r] of [[0.5, 0.62, 0.06], [0.56, 0.46, 0.04]] as const) {
        const n = new THREE.Vector3((sx * x) / 0.66, (y - 0.447) / 0.52, 0.4).normalize();
        const s = kit.ball(dark, r, r, 0.02, 0, 12);
        s.position.set(n.x * 0.66, 0.447 + n.y * 0.52, n.z * 0.52);
        s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
        rig.head.add(s);
      }
    }
    c.anchors.hat = { y: 0.9, z: -0.02, s: 0.78, tilt: 0 };
    return c;
  },
};

/** The egg everyone starts from (stage 0). */
export function buildEgg(kit: Kit): Rig {
  const base = emptyRig();
  // Half-profile: fuller at the bottom, narrower on top.
  const profile = (a: number) => new THREE.Vector2(Math.max(0.0001, Math.sin(a) * (0.55 + 0.07 * Math.cos(a))), 0.72 - Math.cos(a) * 0.72);
  const pts = Array.from({ length: 29 }, (_, i) => profile((i / 28) * Math.PI));
  base.body.add(kit.part(new THREE.LatheGeometry(pts, 32), kit.toon(0xfff3d6), 0.045));
  for (const [around, up, r, col] of [[-0.55, 1.25, 0.13, 0xff9ec7], [0.5, 1.05, 0.16, 0x86d6ff], [0.2, 1.95, 0.12, 0xa6ecb4], [-0.5, 2.05, 0.07, 0xffd76a], [0.95, 1.7, 0.1, 0xffb36b], [2.3, 1.5, 0.17, 0xffd76a], [-2.2, 1.3, 0.15, 0xc7a9ff], [3, 2, 0.12, 0xff9ec7]] as const) {
    const p = profile(up);
    const q = profile(up + 0.05);
    const slope = q.sub(p);
    const n = new THREE.Vector3(Math.sin(around) * slope.y, -slope.x, Math.cos(around) * slope.y).normalize();
    const spot = kit.ball(kit.toon(col), r, r, 0.025, 0, 16);
    spot.position.set(Math.sin(around) * p.x, p.y, Math.cos(around) * p.x);
    spot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    base.body.add(spot);
  }
  const mouth = at(new THREE.Group(), 0, 0.5, 0.5);
  base.head.add(mouth);
  return { ...base, mouth, height: 1.4, setFace: () => {}, blink: () => {} };
}

/** Crown of the legends (from stage 4), when no hat is worn. */
function buildCrown(kit: Kit) {
  const g = new THREE.Group();
  const gold = kit.toon(0xffcb2e, { emissive: 0xff9a00, emissiveIntensity: 0.22, side: THREE.DoubleSide });
  g.add(at(kit.part(new THREE.CylinderGeometry(0.29, 0.26, 0.14, 24), gold, 0.025), 0, 0.05, 0));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spike = cone(kit, gold, 0.085, 0.22, 10, 0.022);
    g.add(at(spike, Math.sin(a) * 0.25, 0.2, Math.cos(a) * 0.25));
    g.add(at(kit.ball(kit.toon(i % 2 ? 0x4fb6ff : 0xff4d6d), 0.038, 0.038, 0.038, 0.012, 10), Math.sin(a) * 0.29, 0.05, Math.cos(a) * 0.29));
  }
  return g;
}

/** A character at its stage, dressed. */
export function buildPet(kit: Kit, look: CharLook): Rig {
  if (look.stage <= 0) return buildEgg(kit);
  const def = PET_CHAR_BY_ID[look.char] ?? PET_CHAR_BY_ID.star;
  const eq = look.equipped ?? {};
  const color = (eq.color && PET_ITEM_BY_ID[eq.color]?.color) || def.color;
  const { rig, anchors } = BUILDERS[def.id](kit, color);

  if (eq.hat) {
    const hat = buildItem(kit, eq.hat, anchors);
    if (hat) {
      hat.node.position.set(0, anchors.hat.y, anchors.hat.z);
      hat.node.scale.setScalar(anchors.hat.s);
      hat.node.rotation.x = anchors.hat.tilt;
      rig.head.add(hat.node);
      if (hat.tick) {
        live(hat.node);
        rig.extras.push(hat.tick);
      }
    }
  } else if (look.stage >= 4) {
    const crown = buildCrown(kit);
    crown.position.set(0, anchors.hat.y, anchors.hat.z);
    crown.scale.setScalar(anchors.hat.s);
    crown.rotation.x = anchors.hat.tilt;
    rig.head.add(crown);
  }
  if (eq.acc) {
    const acc = buildItem(kit, eq.acc, anchors);
    if (acc) {
      (acc.on === 'head' ? rig.head : def.id === 'star' && acc.on === 'body' ? rig.head : rig.body).add(acc.node);
      if (acc.tick) {
        live(acc.node);
        rig.extras.push(acc.tick);
      }
    }
  }
  if (look.stage >= 3 && eq.acc !== 'acc-wings' && eq.acc !== 'acc-jetpack' && !rig.wings.length) {
    const cape = buildCape(kit, anchors);
    (def.id === 'star' ? rig.head : rig.body).add(cape.node);
    live(cape.node);
    rig.extras.push(cape.tick!);
  }
  // Joints and faces keep moving; everything else on each joint melts into one mesh.
  const joints = [rig.head, ...rig.arms, ...rig.legs, ...rig.ears, ...rig.wings, ...(rig.tail ? [rig.tail] : [])];
  joints.forEach(live);
  [rig.body, ...joints].forEach((j) => kit.bake(j));

  const scale = look.stage === 1 ? 0.78 : look.stage === 2 ? 0.9 : 1;
  rig.root.scale.setScalar(scale);
  rig.root.userData.scale = scale;
  return rig;
}
