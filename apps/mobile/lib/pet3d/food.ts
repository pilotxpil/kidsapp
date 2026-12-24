import * as THREE from 'three';
import type { Kit } from './kit';
import { starGeometry } from '../toon3d';

const put = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T => {
  o.position.set(x, y, z);
  return o;
};

export const FOODS = ['apple', 'banana', 'cupcake', 'cookie', 'watermelon', 'icecream', 'donut', 'strawberry', 'cheese', 'carrot'] as const;
export type FoodId = (typeof FOODS)[number];

/** Chunky toy food, about 0.5 units tall and centred. */
export function buildFood(kit: Kit, id: FoodId): THREE.Group {
  const g = new THREE.Group();
  const green = () => kit.toon(0x3fbf6a);
  switch (id) {
    case 'apple': {
      const geo = new THREE.SphereGeometry(0.24, 22, 16);
      const p = geo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const r = Math.hypot(p.getX(i), p.getZ(i));
        p.setY(i, p.getY(i) * (0.86 + r * 0.5));
      }
      geo.computeVertexNormals();
      g.add(kit.part(geo, kit.toon(0xff4d5e), 0.025));
      g.add(put(kit.stick(kit.toon(0x8b5a2b), 0.018, 0.09, 0.012), 0.01, 0.23, 0));
      const leaf = kit.ball(green(), 0.085, 0.03, 0.05, 0.014, 12);
      leaf.rotation.z = 0.5;
      g.add(put(leaf, 0.09, 0.25, 0));
      break;
    }
    case 'banana': {
      const yellow = kit.toon(0xffdb3f);
      for (let i = 0; i < 9; i++) {
        const a = -0.95 + (i / 8) * 1.9;
        const r = 0.095 * Math.sin(0.55 + (i / 8) * 2.05);
        g.add(put(kit.ball(yellow, Math.max(0.05, r), undefined, undefined, 0.022, 12), Math.sin(a) * 0.27, -Math.cos(a) * 0.27 + 0.2, 0));
      }
      g.add(put(kit.ball(kit.toon(0x8b5a2b), 0.035, 0.035, 0.035, 0.014, 8), 0.245, 0.095, 0));
      break;
    }
    case 'cupcake': {
      g.add(put(kit.part(new THREE.CylinderGeometry(0.2, 0.15, 0.2, 16), kit.toon(0x7ad0ff), 0.024), 0, -0.13, 0));
      const cream = kit.toon(0xff9ad0);
      g.add(put(kit.ball(cream, 0.225, 0.11, 0.225, 0.024, 16), 0, 0.01, 0));
      g.add(put(kit.ball(cream, 0.16, 0.1, 0.16, 0.022, 14), 0, 0.12, 0));
      g.add(put(kit.ball(kit.toon(0xff4d5e), 0.065, 0.065, 0.065, 0.018, 12), 0, 0.24, 0));
      break;
    }
    case 'cookie': {
      const c = kit.part(new THREE.CylinderGeometry(0.25, 0.25, 0.09, 24), kit.toon(0xe0a55a), 0.024);
      c.rotation.x = Math.PI / 2;
      g.add(c);
      for (const [x, y] of [[-0.1, 0.1], [0.09, 0.12], [0.02, -0.03], [-0.13, -0.09], [0.13, -0.1]] as const) g.add(put(kit.ball(kit.toon(0x5b3419), 0.04, 0.04, 0.03, 0, 8), x, y, 0.05));
      break;
    }
    case 'watermelon': {
      const wedge = (r: number, d: number) => {
        const geo = new THREE.CylinderGeometry(r, r, d, 24, 1, false, Math.PI / 2, Math.PI);
        geo.rotateX(Math.PI / 2);
        return geo;
      };
      g.add(put(kit.part(wedge(0.32, 0.12), kit.toon(0x2fae5a), 0.024), 0, 0.12, 0));
      g.add(put(new THREE.Mesh(wedge(0.285, 0.13), kit.toon(0xe9ffd8)), 0, 0.122, 0));
      g.add(put(new THREE.Mesh(wedge(0.255, 0.14), kit.toon(0xff5d6c)), 0, 0.124, 0));
      for (const [x, y] of [[-0.12, 0.2], [0, 0.27], [0.12, 0.2], [-0.05, 0.17], [0.06, 0.18]] as const) g.add(put(new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), kit.flat(0x352a4d)), x, y, 0.072));
      break;
    }
    case 'icecream': {
      const coneMesh = kit.part(new THREE.ConeGeometry(0.15, 0.34, 18), kit.toon(0xe9b368), 0.024);
      coneMesh.rotation.x = Math.PI;
      g.add(put(coneMesh, 0, -0.13, 0));
      g.add(put(kit.ball(kit.toon(0xffc2dd), 0.17, 0.16, 0.17, 0.024, 16), 0, 0.1, 0));
      g.add(put(kit.ball(kit.toon(0x9be8d0), 0.13, 0.12, 0.13, 0.022, 16), 0, 0.27, 0));
      break;
    }
    case 'donut': {
      g.add(kit.part(new THREE.TorusGeometry(0.17, 0.09, 12, 24), kit.toon(0xe0a55a), 0.024, true));
      const icing = new THREE.TorusGeometry(0.17, 0.085, 12, 24);
      g.add(put(new THREE.Mesh(icing, kit.toon(0xff7fc0)), 0, 0, 0.028));
      [0xffffff, 0xffe066, 0x7ad0ff, 0xffffff, 0xffe066, 0x9be86a].forEach((col, i) => {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        const s = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.035, 3, 6), kit.flat(col));
        s.rotation.z = a * 2.3;
        g.add(put(s, Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0.112));
      });
      break;
    }
    case 'strawberry': {
      const pts = [[0.0001, -0.26], [0.08, -0.21], [0.17, -0.06], [0.2, 0.08], [0.15, 0.17], [0.0001, 0.19]].map(([x, y]) => new THREE.Vector2(x, y));
      g.add(kit.part(new THREE.LatheGeometry(pts, 20), kit.toon(0xff3f5c), 0.024));
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const l = kit.ball(green(), 0.09, 0.022, 0.045, 0.012, 10);
        l.position.set(Math.cos(a) * 0.08, 0.19, Math.sin(a) * 0.08);
        l.rotation.y = -a;
        g.add(l);
      }
      for (const [x, y] of [[-0.07, 0.05], [0.07, 0.06], [0, -0.05], [-0.05, -0.13], [0.06, -0.12]] as const) g.add(put(new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 5), kit.flat(0xffe9a0)), x, y, 0.155 + y * 0.18));
      break;
    }
    case 'cheese': {
      const s = new THREE.Shape();
      s.moveTo(-0.26, -0.14);
      s.lineTo(0.26, -0.14);
      s.lineTo(0.26, 0.02);
      s.lineTo(-0.26, 0.16);
      s.closePath();
      const geo = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 });
      geo.center();
      g.add(kit.part(geo, kit.toon(0xffcf3f), 0.024));
      for (const [x, y, r] of [[-0.12, -0.02, 0.045], [0.06, -0.06, 0.035], [0.16, -0.01, 0.025]] as const) g.add(put(kit.ball(kit.toon(0xe6a51e), r, r, 0.015, 0, 10), x, y, 0.12));
      break;
    }
    case 'carrot': {
      const body = kit.part(new THREE.ConeGeometry(0.13, 0.46, 16), kit.toon(0xff8a3d), 0.024);
      body.rotation.x = Math.PI;
      g.add(put(body, 0, -0.05, 0));
      for (const a of [-0.4, 0, 0.4]) {
        const l = kit.ball(green(), 0.035, 0.12, 0.03, 0.014, 8);
        l.rotation.z = a;
        g.add(put(l, -Math.sin(a) * 0.1, 0.25, 0));
      }
      break;
    }
  }
  return g;
}

/** The one thing nobody wants to catch: a striped smelly sock. */
export function buildSock(kit: Kit): THREE.Group {
  const g = new THREE.Group();
  const main = kit.toon(0x9aa86a);
  const band = kit.toon(0x5e6b3a);
  g.add(put(kit.stick(main, 0.12, 0.26), 0, 0.08, 0));
  const foot = kit.stick(main, 0.12, 0.18);
  foot.rotation.z = Math.PI / 2;
  g.add(put(foot, 0.11, -0.15, 0));
  for (const y of [0.24, 0.13]) g.add(put(new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.128, 0.05, 16), band), 0, y, 0));
  g.add(put(kit.ball(band, 0.1, 0.1, 0.1, 0, 12), 0.24, -0.15, 0.03));
  const stink = kit.flat(0xb6e04a, { transparent: true, opacity: 0.85 });
  for (const sx of [-1, 0, 1]) {
    const curve = new THREE.CatmullRomCurve3([0, 1, 2, 3].map((i) => new THREE.Vector3(sx * 0.13 + (i % 2 ? 0.035 : -0.035), 0.38 + i * 0.07, 0)));
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.014, 5), stink));
  }
  return g;
}

/** A sparkle: the pet currency, drawn as a glossy violet star. */
export function buildSparkle(kit: Kit, size = 0.24): THREE.Group {
  const geo = starGeometry(size, size * 0.52, size * 0.22, { thickness: size * 0.2, size: size * 0.16, segments: 2 });
  return kit.part(geo, kit.toon(0xb06bff, { emissive: 0x7a2bff, emissiveIntensity: 0.4 }), 0.024);
}
