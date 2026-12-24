import * as THREE from 'three';
import { starGeometry } from '../toon3d';
import { INK, type Kit } from './kit';

/** Where gear sits on a character. Head values are in head space, the rest in body space. */
export interface ItemAnchors {
  hat: { y: number; z: number; s: number; tilt: number };
  eyes: { x: number; y: number; z: number; r: number };
  ears: { x: number; y: number; top: number };
  /** `flat`: the character has no neck (the star), so neckwear sits on its front. */
  neck: { y: number; r: number; z: number; flat?: boolean };
  chest: { y: number; z: number };
  back: { y: number; z: number };
}

export interface BuiltItem {
  node: THREE.Group;
  on: 'head' | 'body';
  tick?: (t: number, dt: number) => void;
}

const put = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T => {
  o.position.set(x, y, z);
  return o;
};

const dome = (kit: Kit, mat: THREE.Material, r: number, h: number, outline = 0.028) => {
  const geo = new THREE.SphereGeometry(1, 26, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  geo.scale(r, h, r);
  return kit.part(geo, mat, outline);
};
const disc = (kit: Kit, mat: THREE.Material, r1: number, r2: number, h: number, outline = 0.025) =>
  kit.part(new THREE.CylinderGeometry(r1, r2, h, 28), mat, outline);

function flower(kit: Kit, color: number) {
  const g = new THREE.Group();
  const petal = kit.toon(color);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    g.add(put(kit.ball(petal, 0.055, 0.055, 0.035, 0.014, 10), Math.cos(a) * 0.065, Math.sin(a) * 0.065, 0));
  }
  g.add(put(kit.ball(kit.toon(0xffb020), 0.045, 0.045, 0.04, 0.012, 10), 0, 0, 0.03));
  return g;
}

/** Hats are built around y = 0 (the brim) for a head about 0.36 wide; anchors scale them. */
export function buildItem(kit: Kit, id: string, a: ItemAnchors): BuiltItem | null {
  const g = new THREE.Group();
  const head = (tick?: BuiltItem['tick']): BuiltItem => ({ node: g, on: 'head', tick });
  const body = (tick?: BuiltItem['tick']): BuiltItem => ({ node: g, on: 'body', tick });
  switch (id) {
    case 'hat-party': {
      g.add(put(kit.part(new THREE.ConeGeometry(0.28, 0.62, 26), kit.toon(0xff6fb5), 0.028), 0, 0.27, 0));
      for (const [y, r] of [[0.08, 0.235], [0.25, 0.155]] as const) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.026, 8, 26), kit.toon(0xffe066));
        ring.rotation.x = Math.PI / 2;
        g.add(put(ring, 0, y, 0));
      }
      g.add(put(kit.ball(kit.toon(0xffe066), 0.09), 0, 0.6, 0));
      return head();
    }
    case 'hat-beanie': {
      g.add(dome(kit, kit.toon(0x4fa3ff), 0.42, 0.4));
      const band = kit.part(new THREE.TorusGeometry(0.41, 0.075, 12, 30), kit.toon(0x2f7fe0), 0.025);
      band.rotation.x = Math.PI / 2;
      g.add(put(band, 0, 0.02, 0));
      g.add(put(kit.ball(kit.toon(0xffffff), 0.12), 0, 0.46, 0));
      return head();
    }
    case 'hat-cap': {
      g.add(dome(kit, kit.toon(0xff4d5e), 0.4, 0.34));
      const visor = new THREE.CylinderGeometry(0.34, 0.34, 0.045, 28, 1, false, -Math.PI / 2, Math.PI);
      visor.scale(1, 1, 1.15);
      g.add(put(kit.part(visor, kit.toon(0xcc2c3d), 0.022), 0, 0.03, 0.27));
      g.add(put(kit.ball(kit.toon(0xffffff), 0.045), 0, 0.34, 0));
      return head();
    }
    case 'hat-flowers': {
      const vine = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.035, 8, 32), kit.toon(0x3fbf6a));
      vine.rotation.x = Math.PI / 2;
      g.add(put(vine, 0, 0.03, 0));
      const colors = [0xff8fc8, 0xffe066, 0x8fd3ff, 0xffffff, 0xc7a9ff];
      for (let i = 0; i < 9; i++) {
        const t = (i / 9) * Math.PI * 2;
        const f = flower(kit, colors[i % colors.length]!);
        f.position.set(Math.sin(t) * 0.42, 0.05, Math.cos(t) * 0.42);
        f.rotation.y = t;
        g.add(f);
      }
      return head();
    }
    case 'hat-wizard': {
      const purple = kit.toon(0x7b4dff);
      g.add(disc(kit, kit.toon(0x5b2bd8), 0.56, 0.58, 0.05));
      g.add(put(kit.part(new THREE.CylinderGeometry(0.2, 0.36, 0.36, 26), purple, 0.026), 0, 0.2, 0));
      const tip = kit.part(new THREE.ConeGeometry(0.205, 0.46, 26), purple, 0.026);
      tip.position.set(0.045, 0.58, -0.03);
      tip.rotation.z = -0.22;
      g.add(tip);
      const star = new THREE.Mesh(starGeometry(0.1, 0.05, 0.02, { thickness: 0.012, size: 0.012, segments: 2 }), kit.flat(0xffe066));
      star.rotation.x = -0.35;
      g.add(put(star, 0, 0.22, 0.31));
      g.add(put(new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), kit.flat(0xffe066)), 0.15, 0.42, 0.14));
      return head();
    }
    case 'hat-pirate': {
      const black = kit.toon(0x352a4d);
      g.add(dome(kit, black, 0.36, 0.32));
      const brim = new THREE.Shape();
      brim.moveTo(-0.62, 0.02);
      brim.quadraticCurveTo(-0.4, 0.46, 0, 0.44);
      brim.quadraticCurveTo(0.4, 0.46, 0.62, 0.02);
      brim.quadraticCurveTo(0, 0.14, -0.62, 0.02);
      const geo = new THREE.ExtrudeGeometry(brim, { depth: 0.05, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2 });
      g.add(put(kit.part(geo, black, 0.024), 0, -0.04, 0.27));
      const bone = kit.flat(0xffffff);
      g.add(put(new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 10), bone), 0, 0.24, 0.35));
      g.add(put(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.05), bone), 0, 0.17, 0.36));
      for (const sx of [-1, 1]) {
        g.add(put(new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), kit.flat(INK)), sx * 0.03, 0.245, 0.42));
        const cross = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.2, 4, 6), bone);
        cross.rotation.z = sx * 1.1;
        g.add(put(cross, 0, 0.13, 0.355));
      }
      return head();
    }
    case 'hat-chef': {
      const white = kit.toon(0xffffff);
      g.add(put(disc(kit, white, 0.35, 0.33, 0.26), 0, 0.1, 0));
      for (let i = 0; i < 6; i++) {
        const t = (i / 6) * Math.PI * 2;
        g.add(put(kit.ball(white, 0.2, 0.18, 0.2, 0.026, 16), Math.sin(t) * 0.24, 0.32, Math.cos(t) * 0.24));
      }
      g.add(put(kit.ball(white, 0.26, 0.2, 0.26, 0, 16), 0, 0.42, 0));
      return head();
    }
    case 'hat-viking': {
      const steel = kit.toon(0xb9c4d8);
      const gold = kit.toon(0xffc93a);
      g.add(dome(kit, steel, 0.42, 0.38));
      g.add(put(disc(kit, gold, 0.43, 0.43, 0.09), 0, 0.03, 0));
      const strip = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.035, 8, 20, Math.PI), gold);
      strip.rotation.y = Math.PI / 2;
      strip.scale.y = 0.95;
      g.add(strip);
      for (const sx of [-1, 1]) {
        const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(sx * 0.36, 0.14, 0), new THREE.Vector3(sx * 0.6, 0.18, 0), new THREE.Vector3(sx * 0.68, 0.44, 0)]);
        for (let i = 0; i < 7; i++) {
          const b = kit.ball(kit.toon(0xfff2d0), 0.1 - i * 0.012, undefined, undefined, 0.022, 12);
          b.position.copy(curve.getPoint(i / 6));
          g.add(b);
        }
      }
      return head();
    }
    case 'hat-propeller': {
      const colors = [0xff4d5e, 0xffd23f, 0x3fbf6a, 0x4fa3ff];
      colors.forEach((col, i) => {
        const geo = new THREE.SphereGeometry(1, 10, 12, (i / 4) * Math.PI * 2, Math.PI / 2, 0, Math.PI / 2);
        geo.scale(0.4, 0.34, 0.4);
        g.add(new THREE.Mesh(geo, kit.toon(col)));
      });
      const shell = dome(kit, kit.toon(0xffffff), 0.392, 0.332, 0.034);
      g.add(shell);
      g.add(put(kit.stick(kit.toon(0xffffff), 0.022, 0.12, 0.016), 0, 0.4, 0));
      const blades = put(new THREE.Group(), 0, 0.5, 0);
      for (const sx of [-1, 1]) {
        const b = kit.ball(kit.toon(sx > 0 ? 0xff4d5e : 0x4fa3ff), 0.2, 0.025, 0.07, 0.018, 14);
        b.rotation.x = sx * 0.35;
        blades.add(put(b, sx * 0.2, 0, 0));
      }
      blades.add(kit.ball(kit.toon(0xffd23f), 0.05, 0.05, 0.05, 0.014, 10));
      g.add(blades);
      return head((_t, dt) => {
        blades.rotation.y += dt * 9;
      });
    }
    case 'hat-halo': {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.05, 12, 36), kit.toon(0xffe27a, { emissive: 0xffc000, emissiveIntensity: 0.65 }));
      ring.rotation.x = Math.PI / 2 - 0.12;
      g.add(put(ring, 0, 0.32, 0));
      return head((t) => {
        ring.position.y = 0.32 + Math.sin(t * 2.4) * 0.035;
      });
    }
    case 'acc-glasses': {
      const black = kit.toon(0x241547);
      const frame = kit.toon(0xff8a3d);
      for (const sx of [-1, 1]) {
        g.add(put(kit.block(frame, a.eyes.r * 3.3, a.eyes.r * 2.8, 0.05, 0.02, 0.02), sx * a.eyes.x, a.eyes.y, a.eyes.z + 0.06));
        g.add(put(kit.block(black, a.eyes.r * 2.7, a.eyes.r * 2.2, 0.05, 0.02, 0), sx * a.eyes.x, a.eyes.y, a.eyes.z + 0.082));
        const glint = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.07, 4, 6), kit.flat(0xffffff, { transparent: true, opacity: 0.8 }));
        glint.rotation.z = -0.7;
        g.add(put(glint, sx * a.eyes.x - 0.05, a.eyes.y + 0.045, a.eyes.z + 0.118));
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.03, 0.36), frame);
        arm.rotation.y = -sx * 0.32;
        g.add(put(arm, sx * (a.eyes.x + a.eyes.r * 1.75), a.eyes.y + 0.04, a.eyes.z - 0.1));
      }
      g.add(put(new THREE.Mesh(new THREE.BoxGeometry(a.eyes.x, 0.035, 0.03), frame), 0, a.eyes.y + 0.05, a.eyes.z + 0.09));
      return head();
    }
    case 'acc-bow': {
      const red = kit.toon(0xff4d5e);
      for (const sx of [-1, 1]) {
        const c = kit.part(new THREE.ConeGeometry(0.13, 0.24, 18), red, 0.022);
        c.rotation.z = sx * (Math.PI / 2);
        c.scale.z = 0.6;
        g.add(put(c, sx * 0.13, 0, 0));
      }
      g.add(kit.ball(kit.toon(0xcc2c3d), 0.065, 0.065, 0.06, 0.018, 14));
      put(g, 0, a.neck.y - (a.neck.flat ? 0.17 : 0.03), a.neck.z + (a.neck.flat ? 0.06 : 0.08));
      return body();
    }
    case 'acc-scarf': {
      const green = kit.toon(0x1dbf7f);
      const stripe = kit.toon(0xffffff);
      const r = a.neck.flat ? 0.38 : a.neck.r + 0.04;
      const ring = new THREE.TorusGeometry(r, 0.095, 12, 32);
      ring.rotateX(Math.PI / 2);
      if (a.neck.flat) ring.scale(1.3, 0.9, 0.86);
      const y = a.neck.y - (a.neck.flat ? 0.17 : 0.02);
      g.add(put(kit.part(ring, green, 0.024, true), 0, y, 0));
      const tail = put(new THREE.Group(), 0.17, y - 0.03, r + 0.03);
      tail.add(put(kit.block(green, 0.17, 0.36, 0.09, 0.03, 0.02), 0, -0.17, 0));
      for (const dy of [-0.12, -0.26]) tail.add(put(new THREE.Mesh(new THREE.BoxGeometry(0.172, 0.045, 0.095), stripe), 0, dy, 0));
      tail.rotation.z = 0.12;
      g.add(tail);
      return body((t) => {
        tail.rotation.x = -0.1 + Math.sin(t * 2.2) * 0.08;
      });
    }
    case 'acc-headphones': {
      const orange = kit.toon(0xff8a3d);
      const span = a.ears.x + 0.05;
      const h = a.ears.top - a.ears.y + 0.04;
      const arc = new THREE.TorusGeometry(1, 0.05, 10, 30, Math.PI);
      arc.scale(span, h, 1);
      g.add(put(kit.part(arc, orange, 0.022, true), 0, a.ears.y, 0));
      for (const sx of [-1, 1]) {
        const cup = kit.part(new THREE.CylinderGeometry(0.17, 0.17, 0.13, 22), orange, 0.026);
        cup.rotation.z = Math.PI / 2;
        g.add(put(cup, sx * span, a.ears.y, 0));
        const pad = kit.part(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 20), kit.toon(0x352a4d), 0);
        pad.rotation.z = Math.PI / 2;
        g.add(put(pad, sx * (span + 0.06), a.ears.y, 0));
      }
      return head();
    }
    case 'acc-medal': {
      for (const sx of [-1, 1]) {
        const r = kit.block(kit.toon(sx > 0 ? 0x2f7fe0 : 0xff4d5e), 0.07, 0.3, 0.03, 0.012, 0.014);
        r.rotation.z = -sx * 0.42;
        g.add(put(r, sx * 0.065, 0.12, 0));
      }
      const gold = kit.toon(0xffcb2e, { emissive: 0xff9a00, emissiveIntensity: 0.2 });
      const coin = kit.part(new THREE.CylinderGeometry(0.12, 0.12, 0.045, 24), gold, 0.02);
      coin.rotation.x = Math.PI / 2;
      g.add(put(coin, 0, -0.06, 0.03));
      const star = new THREE.Mesh(starGeometry(0.065, 0.032, 0.01, { thickness: 0.008, size: 0.008, segments: 1 }), kit.flat(0xfff3b0));
      g.add(put(star, 0, -0.06, 0.062));
      put(g, 0, a.chest.y, a.chest.z + 0.04);
      return body();
    }
    case 'acc-wings': {
      const white = kit.toon(0xffffff);
      const wings: THREE.Group[] = [];
      for (const sx of [-1, 1]) {
        const w = put(new THREE.Group(), sx * 0.12, 0, 0);
        for (let i = 0; i < 4; i++) {
          const f = kit.ball(white, 0.34 - i * 0.055, 0.1 - i * 0.008, 0.045, 0.022, 16);
          const ang = 0.75 - i * 0.42;
          f.position.set(sx * Math.cos(ang) * (0.32 - i * 0.03), Math.sin(ang) * 0.32, -0.01 * i);
          f.rotation.z = sx * ang;
          w.add(f);
        }
        w.userData.side = sx;
        g.add(w);
        wings.push(w);
      }
      put(g, 0, a.back.y, a.back.z - 0.05);
      return body((t) => wings.forEach((w) => (w.rotation.y = (w.userData.side as number) * (0.3 + Math.sin(t * 5) * 0.28))));
    }
    case 'acc-jetpack': {
      const flames: THREE.Mesh[] = [];
      for (const sx of [-1, 1]) {
        g.add(put(kit.stick(kit.toon(0xe9eef8), 0.115, 0.26), sx * 0.14, 0, 0));
        g.add(put(kit.part(new THREE.ConeGeometry(0.1, 0.16, 16), kit.toon(0xff4d5e), 0.022), sx * 0.14, 0.27, 0));
        g.add(put(disc(kit, kit.toon(0x352a4d), 0.07, 0.1, 0.08, 0.02), sx * 0.14, -0.26, 0));
        const f = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.26, 12), kit.flat(0xff9a2e));
        f.rotation.x = Math.PI;
        g.add(put(f, sx * 0.14, -0.42, 0));
        const core = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.16, 10), kit.flat(0xfff0a0));
        core.rotation.x = Math.PI;
        g.add(put(core, sx * 0.14, -0.38, 0.02));
        flames.push(f, core);
      }
      put(g, 0, a.back.y, a.back.z - 0.1);
      return body((t) => flames.forEach((f, i) => (f.scale.y = 0.85 + 0.3 * Math.abs(Math.sin(t * 17 + i * 1.3)))));
    }
    default:
      return null;
  }
}

/** The hero cape (from stage 3): a cloth strip that ripples. */
export function buildCape(kit: Kit, a: ItemAnchors): BuiltItem {
  const node = new THREE.Group();
  const geo = new THREE.PlaneGeometry(1, 0.72, 8, 6);
  const mat = kit.toon(0xff4d5e, { side: THREE.DoubleSide });
  const cloth = new THREE.Mesh(geo, mat);
  const base = Float32Array.from(geo.getAttribute('position').array);
  node.add(cloth);
  const flat = !!a.neck.flat;
  const top = flat ? a.back.y + 0.05 : a.neck.y - 0.02;
  node.position.set(0, top, a.back.z + (flat ? 0.02 : 0.12));
  if (!flat) {
    const collar = new THREE.TorusGeometry(a.neck.r - 0.02, 0.05, 10, 26);
    collar.rotateX(Math.PI / 2);
    node.add(put(kit.part(collar, mat, 0.02, true), 0, 0, -a.back.z - 0.12));
  }
  let last = -1;
  return {
    node,
    on: 'body',
    tick: (t) => {
      if (t - last < 0.03) return;
      last = t;
      const pos = geo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = base[i * 3]!;
        const k = 0.5 - base[i * 3 + 1]! / 0.72; // 0 at the shoulders, 1 at the hem
        pos.setXYZ(i, x * (0.55 + 0.5 * k), -k * 0.72, -0.12 - k * 0.26 - Math.sin(t * 3.2 + k * 3 + x * 3) * 0.055 * k - Math.cos(x * 2.6) * 0.06 + 0.02);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    },
  };
}
