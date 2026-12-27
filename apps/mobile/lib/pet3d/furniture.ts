import * as THREE from 'three';
import { FURNITURE_BY_ID, ROOM_SPOT_BY_ID, type PetRoom } from '@kidsapp/shared';
import { starGeometry } from '../toon3d';
import { shade, type Kit } from './kit';

const put = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T => {
  o.position.set(x, y, z);
  return o;
};
const cyl = (kit: Kit, mat: THREE.Material, r1: number, r2: number, h: number, outline = 0.022, seg = 24) => kit.part(new THREE.CylinderGeometry(r1, r2, h, seg), mat, outline);
const star = (size: number) => starGeometry(size, size * 0.5, 0.02, { thickness: 0.012, size: 0.012, segments: 2 });

function heart(size: number) {
  const s = new THREE.Shape();
  s.moveTo(0, -0.5 * size);
  s.bezierCurveTo(-0.95 * size, 0.1 * size, -0.6 * size, 0.8 * size, 0, 0.33 * size);
  s.bezierCurveTo(0.6 * size, 0.8 * size, 0.95 * size, 0.1 * size, 0, -0.5 * size);
  return new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 10 });
}

function poster(kit: Kit, paper: number, art: THREE.BufferGeometry, ink: number) {
  const g = new THREE.Group();
  g.add(kit.block(kit.toon(0xffffff), 0.56, 0.68, 0.04, 0.012, 0.022));
  g.add(put(new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.59, 0.02), kit.toon(paper)), 0, 0, 0.022));
  g.add(put(new THREE.Mesh(art, kit.toon(ink)), 0, 0, 0.04));
  return g;
}

/** Floor pieces stand on y = 0 and face the camera; wall pieces are centred on their spot. */
export function buildFurniture(kit: Kit, id: string, movers: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  const wood = kit.toon(0xb5733a);
  const white = kit.toon(0xffffff);
  switch (id) {
    case 'plant': {
      g.add(put(cyl(kit, kit.toon(0xff8a5c), 0.2, 0.14, 0.28), 0, 0.14, 0), put(cyl(kit, kit.toon(0xff8a5c), 0.225, 0.225, 0.07), 0, 0.28, 0));
      const leaf = kit.toon(0x37b45c);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const l = kit.ball(leaf, 0.09, 0.27, 0.05, 0.02, 12);
        l.position.set(Math.sin(a) * 0.15, 0.52, Math.cos(a) * 0.15);
        l.rotation.set(Math.cos(a) * 0.5, 0, -Math.sin(a) * 0.5);
        g.add(l);
      }
      g.add(put(kit.ball(kit.toon(0x55cf72), 0.09, 0.3, 0.06, 0.02, 12), 0, 0.62, 0));
      break;
    }
    case 'bed': {
      g.add(put(kit.block(wood, 0.92, 0.22, 0.86, 0.05, 0.025), 0, 0.15, 0));
      g.add(put(kit.block(wood, 0.96, 0.66, 0.1, 0.05, 0.025), 0, 0.36, -0.42));
      g.add(put(kit.block(white, 0.84, 0.16, 0.78, 0.06, 0.02), 0, 0.31, 0.02));
      g.add(put(kit.block(kit.toon(0x7b61ff), 0.88, 0.16, 0.5, 0.06, 0.022), 0, 0.35, 0.18));
      g.add(put(kit.ball(kit.toon(0xffe9a8), 0.25, 0.09, 0.14, 0.02, 16), 0, 0.44, -0.22));
      for (const [x, z] of [[-0.24, 0.08], [0.2, 0.2], [-0.05, 0.32]] as const) {
        const s = new THREE.Mesh(star(0.07), kit.flat(0xffe066));
        s.rotation.x = -Math.PI / 2;
        g.add(put(s, x, 0.435, z));
      }
      break;
    }
    case 'lamp': {
      g.add(put(cyl(kit, kit.toon(0x6e6597), 0.18, 0.2, 0.06), 0, 0.03, 0), put(kit.stick(kit.toon(0x6e6597), 0.028, 0.95, 0.018), 0, 0.52, 0));
      g.add(put(cyl(kit, kit.toon(0xffd23f, { emissive: 0xffb300, emissiveIntensity: 0.55 }), 0.15, 0.29, 0.32), 0, 1.12, 0));
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 12), kit.flat(0xfff0a0, { transparent: true, opacity: 0.18, depthWrite: false }));
      g.add(put(glow, 0, 1.05, 0));
      break;
    }
    case 'beanbag': {
      const c = kit.toon(0xff5d8f);
      g.add(put(kit.ball(c, 0.43, 0.27, 0.42, 0.028), 0, 0.25, 0), put(kit.ball(c, 0.33, 0.33, 0.2, 0.028), 0, 0.44, -0.18));
      g.add(put(kit.ball(kit.toon(0xff86ad), 0.26, 0.09, 0.22, 0, 16), 0, 0.46, 0.07));
      break;
    }
    case 'toybox': {
      g.add(put(kit.block(kit.toon(0x35b4ff), 0.72, 0.4, 0.46, 0.05, 0.025), 0, 0.21, 0));
      const front = new THREE.Mesh(star(0.13), kit.toon(0xffe066));
      g.add(put(front, 0, 0.21, 0.235));
      const bear = kit.toon(0xb98350);
      g.add(put(kit.ball(bear, 0.17, 0.16, 0.15, 0.022, 18), -0.15, 0.53, 0));
      for (const sx of [-1, 1]) {
        g.add(put(kit.ball(bear, 0.06, 0.06, 0.04, 0.018, 12), -0.15 + sx * 0.13, 0.66, 0));
        g.add(put(new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), kit.flat(0x241547)), -0.15 + sx * 0.06, 0.56, 0.14));
      }
      g.add(put(kit.ball(kit.toon(0xf2d3a8), 0.07, 0.055, 0.05, 0, 12), -0.15, 0.49, 0.125));
      const ball = kit.ball(kit.toon(0xff4d5e), 0.15, 0.15, 0.15, 0.022, 18);
      g.add(put(ball, 0.18, 0.5, 0.02));
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.022, 6, 24), white);
      band.rotation.set(0.5, 0.6, 0);
      g.add(put(band, 0.18, 0.5, 0.02));
      break;
    }
    case 'table': {
      g.add(put(cyl(kit, white, 0.44, 0.44, 0.07), 0, 0.46, 0), put(kit.stick(wood, 0.06, 0.34), 0, 0.24, 0), put(cyl(kit, wood, 0.2, 0.24, 0.06), 0, 0.03, 0));
      g.add(put(cyl(kit, kit.toon(0xff9ac8), 0.24, 0.24, 0.17), 0, 0.59, 0), put(cyl(kit, white, 0.17, 0.17, 0.13), 0, 0.74, 0));
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        g.add(put(new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), kit.toon(0xff4d5e)), Math.sin(a) * 0.2, 0.69, Math.cos(a) * 0.2));
      }
      g.add(put(kit.stick(kit.toon(0x7ae0ff), 0.02, 0.1, 0.012), 0, 0.87, 0));
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8).scale(1, 1.6, 1), kit.flat(0xffb020));
      g.add(put(flame, 0, 0.99, 0));
      break;
    }
    case 'bookshelf': {
      g.add(put(kit.block(wood, 0.86, 1.3, 0.3, 0.04, 0.028), 0, 0.66, -0.06));
      const dark = kit.toon(0x7d4d24);
      const books = [0xff5d6c, 0x35b4ff, 0xffd23f, 0x3fbf6a, 0x9c72ff, 0xff8a3d];
      for (let r = 0; r < 3; r++) {
        const y = 0.13 + r * 0.4;
        g.add(put(new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.34, 0.02), dark), 0, y + 0.17, 0.095));
        let x = -0.33;
        for (let i = 0; i < 6; i++) {
          const w = 0.075 + ((i * 7 + r * 3) % 4) * 0.012;
          const h = 0.21 + ((i * 5 + r * 2) % 4) * 0.028;
          if (r === 1 && i > 3) break;
          g.add(put(kit.block(kit.toon(books[(i + r * 2) % 6]!), w, h, 0.12, 0.012, 0.012), x + w / 2, y + h / 2 + 0.005, 0.13));
          x += w + 0.022;
        }
        if (r === 1) g.add(put(kit.ball(kit.toon(0x35b4ff), 0.11, 0.11, 0.11, 0.016, 16), 0.24, y + 0.13, 0.14));
      }
      break;
    }
    case 'drums': {
      const red = kit.toon(0xff4d5e);
      const kick = cyl(kit, red, 0.29, 0.29, 0.3, 0.025, 28);
      kick.rotation.x = Math.PI / 2;
      const skin = cyl(kit, white, 0.25, 0.25, 0.02, 0, 28);
      skin.rotation.x = Math.PI / 2;
      g.add(put(kick, 0, 0.3, 0), put(skin, 0, 0.3, 0.155), put(new THREE.Mesh(star(0.12), kit.toon(0xffb020)), 0, 0.3, 0.17));
      for (const sx of [-1, 1]) {
        const tom = new THREE.Group();
        tom.add(cyl(kit, red, 0.15, 0.15, 0.17, 0.02), put(cyl(kit, white, 0.14, 0.14, 0.02, 0), 0, 0.09, 0));
        tom.rotation.x = 0.3;
        g.add(put(tom, sx * 0.17, 0.69, -0.02));
        g.add(put(kit.stick(kit.toon(0x6e6597), 0.016, 0.88, 0.012), sx * 0.42, 0.46, -0.1));
        const cymbal = cyl(kit, kit.toon(0xffcb2e), 0.03, 0.21, 0.05, 0.016);
        cymbal.rotation.z = sx * 0.2;
        g.add(put(cymbal, sx * 0.42, 0.94, -0.1));
      }
      break;
    }
    case 'aquarium': {
      g.add(put(kit.block(wood, 0.86, 0.34, 0.44, 0.04, 0.025), 0, 0.18, 0));
      g.add(put(new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.06, 0.34), kit.toon(0xf7d58b)), 0, 0.4, 0));
      for (const [x, h] of [[-0.25, 0.16], [0.27, 0.22]] as const) g.add(put(kit.ball(kit.toon(0x37b45c), 0.035, h, 0.03, 0.01, 10), x, 0.42 + h * 0.8, -0.05));
      for (const [i, c] of [0xff8a3d, 0xffd23f, 0xff6fb5].entries()) {
        const fish = new THREE.Group();
        fish.add(new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8).scale(0.08, 0.055, 0.03), kit.toon(c)));
        const tail = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.07, 3), kit.toon(c));
        tail.rotation.z = -Math.PI / 2;
        fish.add(put(tail, -0.09, 0, 0));
        fish.add(put(new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 5), kit.flat(0x241547)), 0.05, 0.015, 0.026));
        fish.userData = { kind: 'fish', speed: 0.7 + i * 0.25, phase: i * 2.1, base: 0.52 + i * 0.1 };
        g.add(put(fish, 0, 0.52 + i * 0.1, 0.04 - i * 0.05));
        movers.push(fish);
      }
      const water = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.48, 0.4), kit.toon(0x4fc3ff, { transparent: true, opacity: 0.35, depthWrite: false }));
      water.renderOrder = 3;
      g.add(put(water, 0, 0.62, 0));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(put(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.52, 0.03), kit.toon(0x3a2b66)), sx * 0.42, 0.62, sz * 0.2));
      g.add(put(kit.block(kit.toon(0x3a2b66), 0.88, 0.06, 0.46, 0.02, 0.02), 0, 0.89, 0));
      break;
    }
    case 'arcade': {
      const body = kit.toon(0x7b4dff);
      g.add(put(kit.block(body, 0.62, 0.62, 0.5, 0.04, 0.028), 0, 0.32, 0), put(kit.block(body, 0.62, 0.78, 0.34, 0.04, 0.028), 0, 0.98, -0.08));
      const screen = put(new THREE.Group(), 0, 0.98, 0.1);
      screen.rotation.x = -0.12;
      screen.add(kit.block(kit.toon(0x241547), 0.52, 0.42, 0.03, 0.012, 0));
      screen.add(put(new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.35, 0.01), kit.flat(0x2be3c0)), 0, 0, 0.02));
      for (const [x, y, c] of [[-0.12, 0.08, 0xffffff], [0.06, 0.02, 0xffe066], [0.13, 0.1, 0xff4fa3], [-0.04, -0.1, 0xff4fa3]] as const) screen.add(put(new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.01), kit.flat(c)), x, y, 0.03));
      g.add(screen, put(kit.block(kit.toon(0xffd23f), 0.62, 0.15, 0.36, 0.03, 0.025), 0, 1.4, -0.06));
      const desk = put(kit.block(kit.toon(0x241547), 0.6, 0.06, 0.26, 0.02, 0.02), 0, 0.67, 0.17);
      desk.rotation.x = 0.2;
      g.add(desk, put(kit.stick(white, 0.016, 0.1, 0.01), -0.15, 0.76, 0.2), put(kit.ball(kit.toon(0xff4d5e), 0.05, 0.05, 0.05, 0.014, 12), -0.15, 0.84, 0.2));
      for (const [i, c] of [0x3fe08a, 0xffb020].entries()) g.add(put(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.04, 12), kit.toon(c)), 0.06 + i * 0.12, 0.705, 0.2));
      break;
    }
    case 'rocket': {
      const red = kit.toon(0xff4d5e);
      g.add(put(kit.ball(white, 0.25, 0.62, 0.25, 0.03), 0, 0.86, 0));
      const nose = new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, 0.92).scale(0.262, 0.64, 0.262);
      g.add(put(new THREE.Mesh(nose, red), 0, 0.86, 0));
      const port = cyl(kit, kit.toon(0xffb020), 0.12, 0.12, 0.04, 0.018);
      port.rotation.x = Math.PI / 2;
      const glass = cyl(kit, kit.toon(0x35b4ff), 0.085, 0.085, 0.05, 0);
      glass.rotation.x = Math.PI / 2;
      g.add(put(port, 0, 0.95, 0.24), put(glass, 0, 0.95, 0.25));
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
        const fin = kit.block(red, 0.24, 0.36, 0.06, 0.02, 0.022);
        const f = put(new THREE.Group(), 0, 0.36, 0);
        f.rotation.y = a;
        f.add(put(fin, 0.24, 0, 0));
        fin.rotation.z = 0.3;
        g.add(f);
      }
      g.add(put(cyl(kit, kit.toon(0x6e6597), 0.12, 0.17, 0.14), 0, 0.2, 0), put(cyl(kit, kit.toon(0x4c3a86), 0.36, 0.4, 0.09), 0, 0.05, 0));
      break;
    }
    case 'trophy': {
      const gold = kit.toon(0xffcb2e, { emissive: 0xff9a00, emissiveIntensity: 0.18 });
      g.add(put(kit.block(kit.toon(0x4c3a86), 0.56, 0.24, 0.42, 0.04, 0.025), 0, 0.12, 0), put(cyl(kit, gold, 0.13, 0.19, 0.12), 0, 0.3, 0), put(kit.stick(gold, 0.05, 0.14), 0, 0.42, 0));
      const cup = new THREE.LatheGeometry([[0, 0], [0.16, 0.03], [0.28, 0.2], [0.34, 0.5], [0.3, 0.5], [0, 0.44]].map(([x, y]) => new THREE.Vector2(x, y)), 28);
      g.add(put(kit.part(cup, gold, 0.028), 0, 0.5, 0));
      for (const sx of [-1, 1]) g.add(put(kit.part(new THREE.TorusGeometry(0.14, 0.035, 10, 22), gold, 0.02, true), sx * 0.35, 0.78, 0));
      g.add(put(new THREE.Mesh(star(0.15), white), 0, 0.77, 0.31));
      break;
    }
    // ------------------------------------------------ on the wall
    case 'window': {
      g.add(kit.block(white, 0.74, 0.74, 0.05, 0.02, 0.025));
      g.add(put(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.62, 0.02), kit.flat(0x7fd0ff)), 0, 0, 0.022));
      for (const [x, y, r] of [[-0.12, 0.07, 0.07], [-0.03, 0.1, 0.09], [0.07, 0.07, 0.07]] as const) g.add(put(new THREE.Mesh(new THREE.CircleGeometry(r, 18), kit.flat(0xffffff)), x, y, 0.036));
      g.add(put(new THREE.Mesh(new THREE.CircleGeometry(0.08, 20), kit.flat(0xffe066)), 0.19, 0.2, 0.035));
      g.add(put(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.66, 0.03), white), 0, 0, 0.04), put(new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.05, 0.03), white), 0, 0, 0.04));
      g.add(put(kit.block(wood, 0.86, 0.07, 0.14, 0.02, 0.02), 0, -0.41, 0.05));
      break;
    }
    case 'poster-star':
      return poster(kit, 0x4c3a86, star(0.2), 0xffd23f);
    case 'poster-heart':
      return poster(kit, 0xffe3ef, heart(0.27), 0xa45bff);
    case 'clock': {
      const rim = cyl(kit, kit.toon(0xff8a3d), 0.29, 0.29, 0.07, 0.025, 30);
      const face = cyl(kit, white, 0.235, 0.235, 0.08, 0, 30);
      rim.rotation.x = Math.PI / 2;
      face.rotation.x = Math.PI / 2;
      g.add(rim, face);
      const ink = kit.flat(0x241547);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        g.add(put(new THREE.Mesh(new THREE.CircleGeometry(i % 3 ? 0.011 : 0.02, 8), ink), Math.sin(a) * 0.19, Math.cos(a) * 0.19, 0.043));
      }
      for (const [len, w, speed] of [[0.11, 0.028, 0.02], [0.16, 0.02, 0.24]] as const) {
        const hand = put(new THREE.Group(), 0, 0, 0.05);
        hand.add(put(new THREE.Mesh(new THREE.BoxGeometry(w, len, 0.01), ink), 0, len / 2, 0));
        hand.userData = { kind: 'hand', speed, phase: speed * 90 };
        movers.push(hand);
        g.add(hand);
      }
      break;
    }
    case 'flags': {
      const colors = [0xff4d5e, 0xffd23f, 0x3fbf6a, 0x35b4ff, 0xff6fb5];
      const pts = Array.from({ length: 13 }, (_, i) => new THREE.Vector3(-0.42 + i * 0.07, 0.2 - Math.sin((i / 12) * Math.PI) * 0.14, 0));
      g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.012, 6), kit.toon(0x241547)));
      colors.forEach((c, i) => {
        const k = (i + 0.5) / 5;
        const f = kit.part(new THREE.ConeGeometry(0.09, 0.2, 3).scale(1, 1, 0.25), kit.toon(c), 0.016);
        f.rotation.set(Math.PI, 0, 0);
        g.add(put(f, -0.42 + k * 0.84, 0.09 - Math.sin(k * Math.PI) * 0.14, 0.01));
      });
      break;
    }
    case 'neon': {
      g.add(kit.block(kit.toon(0x2a1a5e), 0.62, 0.7, 0.05, 0.02, 0.025));
      const s = new THREE.Shape();
      [[0.06, 0.26], [-0.16, -0.03], [-0.02, -0.03], [-0.07, -0.26], [0.16, 0.05], [0.02, 0.05]].forEach(([x, y], i) => (i ? s.lineTo(x!, y!) : s.moveTo(x!, y!)));
      const bolt = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 }), kit.flat(0xffe23f));
      bolt.userData = { kind: 'pulse', speed: 3 };
      movers.push(bolt);
      const halo = new THREE.Mesh(new THREE.CircleGeometry(0.27, 24), kit.flat(0xff4fa3, { transparent: true, opacity: 0.35, depthWrite: false }));
      g.add(put(halo, 0, 0, 0.035), put(bolt, 0, 0, 0.045));
      break;
    }
  }
  return g;
}

export const ROOM_W = 3.9;
const WALL_Z = -1.36;

/** The pet's own room: an open box, like a doll house. */
export function roomIsland(kit: Kit, room: PetRoom, movers: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  const floor = kit.toon(room.floor);
  const wall = kit.toon(room.wall);
  const trim = kit.toon(0xffffff);
  g.add(put(kit.block(floor, ROOM_W, 0.22, 2.9, 0.06, 0.035), 0, -0.11, 0));
  const plank = kit.toon(shade(room.floor, -0.16).getHex());
  for (let i = 1; i < 6; i++) g.add(put(new THREE.Mesh(new THREE.BoxGeometry(ROOM_W - 0.14, 0.008, 0.018), plank), 0, 0.003, -1.35 + i * 0.47));
  g.add(put(kit.block(wall, ROOM_W, 2.5, 0.16, 0.05, 0.035), 0, 1.2, WALL_Z - 0.08));
  const stripe = kit.toon(shade(room.wall, 0.14).getHex());
  for (let i = 0; i < 6; i++) g.add(put(new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.34, 0.01), stripe), -1.6 + i * 0.64, 1.22, WALL_Z + 0.003));
  g.add(put(new THREE.Mesh(new THREE.BoxGeometry(ROOM_W - 0.1, 0.13, 0.05), trim), 0, 0.07, WALL_Z + 0.02));
  const rug = cyl(kit, kit.toon(0xff8fc8), 0.86, 0.86, 0.012, 0.01, 36);
  const inner = cyl(kit, kit.toon(0xffe3f1), 0.66, 0.66, 0.012, 0, 36);
  g.add(put(rug, 0, 0.007, 0.12), put(inner, 0, 0.012, 0.12));

  for (const [spotId, id] of Object.entries(room.items)) {
    const spot = ROOM_SPOT_BY_ID[spotId];
    if (!spot || !FURNITURE_BY_ID[id]) continue;
    const piece = buildFurniture(kit, id, movers);
    if (spot.kind === 'wall') piece.position.set(spot.x, spot.d, WALL_Z + 0.03);
    else {
      piece.position.set(spot.x, 0, spot.d);
      piece.rotation.y = -spot.x * 0.22; // turned a little towards the middle
    }
    g.add(piece);
  }
  return g;
}
