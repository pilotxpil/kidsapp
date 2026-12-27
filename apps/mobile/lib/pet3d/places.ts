import * as THREE from 'three';
import { DEFAULT_ROOM, type PetPlaceId, type PetRoom } from '@kidsapp/shared';
import type { Scenery } from '../../constants/themes';
import { roomIsland } from './furniture';
import type { Kit } from './kit';

/** The floating islands Piko lives on. The top of every island is y = 0. */
const DISCO = [0xff4fa3, 0x4fb6ff, 0xffd84a, 0x7b61ff, 0x3fe08a];

/** The island of the kid's own world theme. */
function worldIsland(kit: Kit, scenery: Scenery, movers: THREE.Object3D[]) {
  const island = new THREE.Group();
  const add = (o: THREE.Object3D, x = 0, y = 0, z = 0) => {
    o.position.set(x, y, z);
    island.add(o);
    return o;
  };
  switch (scenery) {
    case 'waves': {
      add(kit.part(new THREE.CylinderGeometry(1.55, 1.15, 0.5, 28), kit.toon(0xf7d58b)), 0, -0.25);
      add(kit.part(new THREE.CylinderGeometry(2.2, 2.2, 0.1, 40), kit.toon(0x4fb3ff, { transparent: true, opacity: 0.85 }), 0.02), 0, -0.42);
      add(kit.part(new THREE.ConeGeometry(0.16, 0.12, 5), kit.toon(0xff8a65), 0.02), 0.95, 0.06, 0.6);
      for (let i = 0; i < 4; i++) {
        const b = add(new THREE.Mesh(new THREE.SphereGeometry(0.1 + i * 0.03, 12, 10), new THREE.MeshBasicMaterial({ color: 0xeaf8ff, transparent: true, opacity: 0.75 })), -1.4 + i * 0.9, 0, 0.6);
        b.userData = { kind: 'rise', base: -0.4, speed: 0.5 + i * 0.15, phase: i * 1.7 };
        movers.push(b);
      }
      break;
    }
    case 'lava': {
      // Cool basalt reads against the orange sky; everything hot glows (unlit materials).
      const ROCK = 0x5a4775;
      const ROCK_DARK = 0x3a2b52;
      const lavaMat = () => new THREE.MeshBasicMaterial({ color: 0xff8a1f });
      add(kit.part(new THREE.CylinderGeometry(1.75, 1.6, 0.36, 11), kit.toon(ROCK)), 0, -0.18);
      const underside = add(kit.part(new THREE.ConeGeometry(1.6, 0.75, 11), kit.toon(ROCK_DARK)), 0, -0.735);
      underside.rotation.x = Math.PI;

      // Lava pools with a hot core, and cracks running between them.
      for (const [x, z, r] of [[0.85, 0.6, 0.3], [-0.35, 0.95, 0.2]] as const) {
        const pool = add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.04, 20), lavaMat()), x, 0.005, z);
        pool.userData = { kind: 'glow', speed: 2.5 + r * 4, phase: x };
        movers.push(pool);
        add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.5, r * 0.5, 0.05, 16), new THREE.MeshBasicMaterial({ color: 0xffd54a })), x, 0.01, z);
      }
      for (const [x, z, len, rot] of [[0.35, 0.75, 0.7, 0.25], [0.95, 0.05, 0.6, 1.4], [-0.75, 0.55, 0.55, -0.6]] as const) {
        const crack = add(new THREE.Mesh(new THREE.BoxGeometry(len, 0.03, 0.06), lavaMat()), x, 0.005, z);
        crack.rotation.y = rot;
      }

      // The volcano (left of Piko so it stays visible): a truncated cone with a crater lip,
      // glowing lava and two flows down its face.
      const V = { x: -1.28, z: -0.42, h: 1.15, top: 0.24, base: 0.56 };
      const volcano = add(new THREE.Group(), V.x, V.h / 2, V.z);
      volcano.add(kit.part(new THREE.CylinderGeometry(V.top, V.base, V.h, 14), kit.toon(ROCK)));
      const lip = kit.part(new THREE.TorusGeometry(V.top, 0.065, 8, 20), kit.toon(ROCK_DARK), 0.02);
      lip.rotation.x = Math.PI / 2;
      lip.position.y = V.h / 2;
      volcano.add(lip);
      const crater = new THREE.Mesh(new THREE.CylinderGeometry(V.top - 0.05, V.top - 0.05, 0.02, 20), new THREE.MeshBasicMaterial({ color: 0xffc23a }));
      crater.position.y = V.h / 2 + 0.005;
      volcano.add(crater);
      const slope = (V.base - V.top) / V.h;
      // θ = 0 faces +z (the camera); the volcano sits left, so the camera is at θ ≈ 0.15
      for (const [start, width, h] of [[-0.12, 0.3, 0.78], [-0.85, 0.2, 0.45]] as const) {
        // radius follows the cone's slope, just above its surface
        const rTop = V.top + 0.015;
        const flow = new THREE.Mesh(
          new THREE.CylinderGeometry(rTop, rTop + slope * h, h, 6, 1, true, start, width),
          new THREE.MeshBasicMaterial({ color: 0xff8a1f, side: THREE.DoubleSide })
        );
        flow.position.y = V.h / 2 - h / 2;
        volcano.add(flow);
      }

      // Rocks and glowing crystals around the rim.
      for (const [x, z, s] of [[1.25, 0.75, 0.17], [0.15, -1.2, 0.14], [-1.45, 0.35, 0.12]] as const) {
        const rock = add(kit.part(new THREE.IcosahedronGeometry(s, 0), kit.toon(ROCK_DARK), 0.02), x, s * 0.5, z);
        rock.rotation.set(x, z, 0);
      }
      for (const [x, z, s, tilt] of [[1.2, -0.45, 1, -0.25], [1.42, -0.15, 0.7, 0.35], [0.95, -0.7, 0.6, 0.1]] as const) {
        const crystal = add(kit.part(new THREE.OctahedronGeometry(0.15, 0), kit.toon(0xff4f6d, { emissive: 0xff2a4a, emissiveIntensity: 0.45 }), 0.02), x, 0.2 * s, z);
        crystal.scale.set(s, s * 1.9, s);
        crystal.rotation.z = tilt;
      }

      // Smoke puffs and embers rising out of the crater.
      const top = { x: V.x, y: V.h + 0.05, z: V.z };
      for (let i = 0; i < 3; i++) {
        const puff = add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 2), kit.toon(0xf6efea, { transparent: true, opacity: 0.8, depthWrite: false })), top.x, top.y, top.z);
        puff.userData = { kind: 'smoke', speed: 0.3, phase: i / 3, x0: top.x, base: top.y };
        movers.push(puff);
      }
      for (let i = 0; i < 6; i++) {
        const e = add(new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffd54a : 0xff7a1a })), top.x, top.y, top.z);
        e.userData = { kind: 'ember', speed: 0.55 + i * 0.1, phase: i * 1.1, x0: top.x, base: top.y };
        movers.push(e);
      }
      break;
    }
    case 'leaves': {
      add(kit.part(new THREE.CylinderGeometry(1.5, 1.2, 0.3, 28), kit.toon(0x3fbf6a)), 0, -0.15);
      add(kit.part(new THREE.CylinderGeometry(1.2, 0.8, 0.45, 28), kit.toon(0x8b5a2b)), 0, -0.52);
      for (const [x, z, s] of [[-1.15, -0.4, 1], [1.2, -0.5, 0.8]] as const) {
        add(kit.part(new THREE.CylinderGeometry(0.09, 0.12, 0.8, 8), kit.toon(0x8b5a2b), 0.02), x, 0.4 * s, z);
        add(kit.part(new THREE.SphereGeometry(0.45 * s, 16, 12), kit.toon(0x2fae5a)), x, 0.95 * s, z);
      }
      add(kit.part(new THREE.SphereGeometry(0.1, 10, 8), kit.toon(0xff4fa3), 0.02), 0.85, 0.08, 0.7);
      break;
    }
    case 'stars': {
      add(kit.part(new THREE.SphereGeometry(1.15, 32, 24), kit.toon(0x7a4dff)), 0, -1.1);
      const ring = add(kit.part(new THREE.TorusGeometry(1.65, 0.07, 10, 48), kit.toon(0xffc233), 0.02), 0, -1.1);
      ring.rotation.x = Math.PI / 2.4;
      const moon = add(kit.part(new THREE.SphereGeometry(0.22, 16, 12), kit.toon(0xe8e0ff), 0.03), 1.8, 0.4, 0);
      moon.userData = { kind: 'orbit', r: 1.9, speed: 0.6, y: 0.2 };
      movers.push(moon);
      break;
    }
    case 'sprinkles': {
      add(kit.part(new THREE.CylinderGeometry(1.4, 1.4, 0.6, 32), kit.toon(0xff9ac8)), 0, -0.3);
      add(kit.part(new THREE.CylinderGeometry(1.45, 1.45, 0.12, 32), kit.toon(0xffffff), 0.02), 0, 0.02);
      for (const [x, color] of [[-1.25, 0x7ae7ff], [1.25, 0xb57bff]] as const) {
        add(kit.part(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 8), kit.toon(0xffffff), 0.015), x, 0.45, -0.3);
        add(kit.part(new THREE.SphereGeometry(0.32, 16, 12), kit.toon(color)), x, 1.0, -0.3);
      }
      add(kit.part(new THREE.SphereGeometry(0.14, 12, 10), kit.toon(0xff3b5c), 0.02), 0.6, 0.22, 0.55);
      break;
    }
  }
  return island;
}

function snowIsland(kit: Kit, movers: THREE.Object3D[]) {
  const g = new THREE.Group();
  const add = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0) => {
    o.position.set(x, y, z);
    g.add(o);
    return o;
  };
  const snow = kit.toon(0xffffff);
  add(kit.part(new THREE.CylinderGeometry(1.7, 1.5, 0.3, 30), snow), 0, -0.15);
  const ice = add(kit.part(new THREE.ConeGeometry(1.5, 0.8, 9), kit.toon(0x9fdcff)), 0, -0.7);
  ice.rotation.x = Math.PI;
  // igloo
  add(kit.part(new THREE.SphereGeometry(0.62, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), kit.toon(0xe4f5ff)), -1.1, 0, -0.5);
  const door = add(kit.part(new THREE.CylinderGeometry(0.25, 0.25, 0.4, 18, 1, false, 0, Math.PI), kit.toon(0xc9e9ff), 0.025), -0.86, 0, 0.02);
  door.rotation.set(Math.PI / 2, Math.PI / 2 + 0.4, 0, 'YXZ');
  const hole = add(new THREE.Mesh(new THREE.CircleGeometry(0.19, 18, 0, Math.PI), kit.flat(0x35507a)), -0.79, 0.005, 0.225);
  hole.rotation.y = 0.4;
  // snowman
  const man = add(new THREE.Group(), 1.2, 0, -0.3);
  for (const [y, r] of [[0.24, 0.28], [0.62, 0.2], [0.92, 0.15]] as const) {
    const b = kit.ball(snow, r);
    b.position.y = y;
    man.add(b);
  }
  const nose = kit.part(new THREE.ConeGeometry(0.035, 0.17, 10), kit.toon(0xff8a3d), 0.012);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 0.92, 0.2);
  man.add(nose);
  for (const [x, y, z] of [[-0.055, 0.97, 0.14], [0.055, 0.97, 0.14], [0, 0.68, 0.195], [0, 0.56, 0.195]] as const) {
    const c = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), kit.flat(0x241547));
    c.position.set(x, y, z);
    man.add(c);
  }
  man.rotation.y = -0.45;
  // pines
  for (const [x, z, s] of [[-0.35, -1.15, 1], [0.6, -1.05, 0.8]] as const) {
    const tree = add(new THREE.Group(), x, 0, z);
    tree.scale.setScalar(s);
    for (const [y, r] of [[0.5, 0.42], [0.82, 0.32], [1.1, 0.21]] as const) {
      const c = kit.part(new THREE.ConeGeometry(r, 0.5, 14), kit.toon(y > 1 ? 0xffffff : 0x2f9e6a));
      c.position.y = y;
      tree.add(c);
    }
  }
  const flake = kit.flat(0xffffff);
  for (let i = 0; i < 14; i++) {
    const x = -1.9 + ((i * 0.83) % 3.8);
    const f = add(new THREE.Mesh(new THREE.SphereGeometry(0.03 + (i % 3) * 0.01, 6, 5), flake), x, 0, -0.9 + (i % 5) * 0.5);
    f.userData = { kind: 'snow', speed: 0.13 + (i % 4) * 0.03, phase: i / 14, x0: x };
    movers.push(f);
  }
  return g;
}

function soccerIsland(kit: Kit, movers: THREE.Object3D[]) {
  const g = new THREE.Group();
  const add = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0) => {
    o.position.set(x, y, z);
    g.add(o);
    return o;
  };
  add(kit.block(kit.toon(0x8b5a2b), 3.7, 0.4, 2.5, 0.1), 0, -0.4);
  add(kit.block(kit.toon(0x45c466), 3.8, 0.24, 2.6, 0.08), 0, -0.12);
  for (let i = 0; i < 3; i++) add(new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.012, 2.4), kit.toon(0x37b058)), -1.2 + i * 1.2, 0.002, 0);
  const line = kit.flat(0xffffff);
  const circle = add(new THREE.Mesh(new THREE.RingGeometry(0.72, 0.78, 40), line), 0, 0.012, 0.15);
  circle.rotation.x = -Math.PI / 2;
  // goal behind the pet
  const post = kit.toon(0xffffff);
  for (const sx of [-1, 1]) add(kit.stick(post, 0.045, 1.15), sx * 1.05, 0.6, -0.95);
  const bar = add(kit.stick(post, 0.045, 2.1), 0, 1.2, -0.95);
  bar.rotation.z = Math.PI / 2;
  const net = kit.flat(0xffffff, { transparent: true, opacity: 0.55 });
  for (let i = 1; i < 9; i++) add(new THREE.Mesh(new THREE.BoxGeometry(0.012, 1.16, 0.012), net), -1.05 + i * 0.2333, 0.6, -1.05);
  for (let i = 1; i < 5; i++) add(new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.012, 0.012), net), 0, i * 0.24, -1.05);
  // ball
  const ball = add(new THREE.Group(), 1.12, 0.2, 0.75);
  ball.add(kit.ball(post, 0.2));
  for (const n of [[0, 0, 1], [0.85, 0.3, 0.42], [-0.85, 0.3, 0.42], [0, 0.94, 0.3], [0.5, -0.72, 0.5], [-0.5, -0.72, 0.5]] as const) {
    const v = new THREE.Vector3(...n).normalize();
    const p = new THREE.Mesh(new THREE.CircleGeometry(0.068, 5), kit.flat(0x241547));
    p.position.copy(v).multiplyScalar(0.203);
    p.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), v);
    ball.add(p);
  }
  ball.userData = { kind: 'spin', speed: 0.8 };
  movers.push(ball);
  // corner flags
  for (const [sx, col] of [[-1, 0xff4d5e], [1, 0xffd23f]] as const) {
    add(kit.stick(post, 0.022, 0.8, 0.016), sx * 1.72, 0.42, -1.08);
    const flag = add(new THREE.Group(), sx * 1.72, 0.7, -1.08);
    const cloth = kit.block(kit.toon(col), 0.32, 0.2, 0.03, 0.01, 0.018);
    cloth.position.x = 0.18;
    flag.add(cloth);
    flag.userData = { kind: 'wave', speed: 2.4, phase: sx };
    movers.push(flag);
  }
  return g;
}

function castleIsland(kit: Kit, movers: THREE.Object3D[]) {
  const g = new THREE.Group();
  const add = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0) => {
    o.position.set(x, y, z);
    g.add(o);
    return o;
  };
  add(kit.part(new THREE.CylinderGeometry(1.75, 1.55, 0.26, 30), kit.toon(0x7ad46f)), 0, -0.13);
  const rock = add(kit.part(new THREE.ConeGeometry(1.55, 0.9, 10), kit.toon(0xa99bc9)), 0, -0.71);
  rock.rotation.x = Math.PI;
  const wall = kit.toon(0xe6dcf5);
  const roof = kit.toon(0x7b61ff);
  const dark = kit.flat(0x4b3a78);
  add(kit.block(wall, 1.9, 0.85, 0.3, 0.04), 0, 0.42, -0.95);
  for (let i = 0; i < 5; i++) add(kit.block(wall, 0.24, 0.2, 0.3, 0.03), -0.76 + i * 0.38, 0.92, -0.95);
  add(new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.42), dark), 0, 0.22, -0.785);
  add(new THREE.Mesh(new THREE.CircleGeometry(0.25, 20, 0, Math.PI), dark), 0, 0.43, -0.785);
  for (const [x, z, h, r] of [[-1.15, -0.8, 1.35, 0.3], [1.15, -0.8, 1.35, 0.3], [0, -1.3, 1.95, 0.34]] as const) {
    add(kit.part(new THREE.CylinderGeometry(r, r * 1.08, h, 20), wall), x, h / 2, z);
    add(kit.part(new THREE.ConeGeometry(r * 1.4, 0.6, 20), roof), x, h + 0.28, z);
    add(new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.12, 4, 10), dark), x, h * 0.72, z + r + 0.005);
    const pole = add(new THREE.Group(), x, h + 0.62, z);
    pole.add(kit.stick(kit.toon(0xffffff), 0.014, 0.22, 0.012));
    const flag = kit.block(kit.toon(0xff4f7e), 0.22, 0.13, 0.02, 0.008, 0.014);
    flag.position.set(0.13, 0.08, 0);
    pole.add(flag);
    pole.userData = { kind: 'wave', speed: 2.2, phase: x };
    movers.push(pole);
  }
  const path = add(new THREE.Mesh(new THREE.PlaneGeometry(0.55, 1.6), kit.toon(0xff6f91)), 0, 0.006, 0);
  path.rotation.x = -Math.PI / 2;
  for (const [x, z, c] of [[-1.3, 0.55, 0xff8fc8], [1.35, 0.45, 0xffe066], [-0.95, 0.95, 0xffffff], [0.95, 1.0, 0xff8fc8]] as const) add(kit.ball(kit.toon(c), 0.08, 0.08, 0.08, 0.02, 10), x, 0.07, z);
  return g;
}

function discoIsland(kit: Kit, movers: THREE.Object3D[]) {
  const g = new THREE.Group();
  const add = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0) => {
    o.position.set(x, y, z);
    g.add(o);
    return o;
  };
  add(kit.block(kit.toon(0x3a2b66), 3.1, 0.34, 2.5, 0.08), 0, -0.19);
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 5; j++) {
      const tile = add(new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.02, 0.44), new THREE.MeshBasicMaterial({ color: DISCO[(i + j) % 5] })), -1.2 + i * 0.48, 0, -0.96 + j * 0.48);
      tile.userData = { kind: 'tile', speed: 1.6, phase: (i * 2 + j * 3) % 5 };
      movers.push(tile);
    }
  }
  for (const sx of [-1, 1]) {
    const speaker = add(new THREE.Group(), sx * 1.32, 0, -0.85);
    const box = kit.block(kit.toon(0x4c3a86), 0.55, 1.15, 0.4, 0.05);
    box.position.y = 0.58;
    speaker.add(box);
    for (const [y, r] of [[0.36, 0.19], [0.85, 0.12]] as const) {
      const c = kit.part(new THREE.CylinderGeometry(r, r, 0.05, 24), kit.toon(0x241547), 0.02);
      c.rotation.x = Math.PI / 2;
      c.position.set(0, y, 0.21);
      speaker.add(c);
      const m = new THREE.Mesh(new THREE.SphereGeometry(r * 0.4, 14, 10), kit.toon(0xff4fa3));
      m.position.set(0, y, 0.235);
      speaker.add(m);
    }
    speaker.rotation.y = -sx * 0.3;
    for (const [i, c] of [[0, 0xff4fa3], [1, 0x4fe0ff]] as const) {
      const pivot = add(new THREE.Group(), sx * (0.35 + i * 0.5), 2.7, -0.9);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.34, 2.7, 20, 1, true), kit.flat(c, { transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide }));
      cone.position.y = -1.35;
      pivot.add(cone);
      pivot.userData = { kind: 'beam', speed: 1.1 + i * 0.5, phase: i * 2 + sx, x0: sx * 0.2 };
      movers.push(pivot);
    }
  }
  const mirror = add(new THREE.Group(), 0, 2.45, -0.75);
  mirror.add(kit.part(new THREE.IcosahedronGeometry(0.3, 2), new THREE.MeshPhongMaterial({ color: 0xdfe8ff, specular: 0xffffff, shininess: 60, flatShading: true }), 0.03));
  mirror.userData = { kind: 'spin', speed: 1.2 };
  movers.push(mirror);
  return g;
}

export function buildPlace(kit: Kit, place: PetPlaceId, scenery: Scenery, movers: THREE.Object3D[], room?: PetRoom): THREE.Group {
  switch (place) {
    case 'room':
      return roomIsland(kit, room ?? DEFAULT_ROOM, movers);
    case 'snow':
      return snowIsland(kit, movers);
    case 'soccer':
      return soccerIsland(kit, movers);
    case 'castle':
      return castleIsland(kit, movers);
    case 'disco':
      return discoIsland(kit, movers);
    default:
      return worldIsland(kit, scenery, movers);
  }
}

/** Sky behind the pet for places that are not the kid's own world (top → bottom). */
export const PLACE_SKY: Partial<Record<PetPlaceId, readonly [string, string]>> = {
  room: ['#6A5BD8', '#C9B8FF'],
  snow: ['#4E8FE0', '#BFE6FF'],
  soccer: ['#2E9BE8', '#A9E8FF'],
  castle: ['#7A6BE8', '#FFC3E0'],
  disco: ['#2A1A5E', '#8A3FC4'],
};

/** Everything on an island that moves by itself. */
export function animatePlace(movers: THREE.Object3D[], t: number) {
  for (const m of movers) {
    const u = m.userData as { kind: string; speed: number; phase?: number; base?: number; x0?: number; r?: number; y?: number };
    if (u.kind === 'rise') {
      const k = ((t * u.speed + (u.phase ?? 0)) % 2.4) / 2.4;
      m.position.y = (u.base ?? 0) + k * 2.6;
      m.scale.setScalar(k > 0.85 ? (1 - k) / 0.15 : 1);
    } else if (u.kind === 'ember') {
      const k = ((t * u.speed + (u.phase ?? 0)) % 1.6) / 1.6;
      m.position.y = (u.base ?? 1.25) + k * 1.6;
      m.position.x = (u.x0 ?? 0) + Math.sin(k * 6 + (u.phase ?? 0)) * 0.25;
      m.scale.setScalar(1 - k * 0.8);
    } else if (u.kind === 'smoke') {
      const k = (t * u.speed + (u.phase ?? 0)) % 1;
      // drifts up and away from Piko (to the left), swelling as it fades
      m.position.y = (u.base ?? 0) + k * 1.2;
      m.position.x = (u.x0 ?? 0) - k * 0.45 + Math.sin(t * 1.5 + (u.phase ?? 0) * 6) * 0.04;
      m.scale.setScalar(0.55 + k * 1.3);
      ((m as THREE.Mesh).material as THREE.MeshToonMaterial).opacity = 0.85 * Math.min(1, k * 6) * (1 - k);
    } else if (u.kind === 'glow') {
      const k = 0.5 + 0.5 * Math.sin(t * u.speed + (u.phase ?? 0));
      ((m as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setRGB(1, 0.35 + 0.3 * k, 0.05 + 0.08 * k, THREE.SRGBColorSpace);
    } else if (u.kind === 'orbit') {
      m.position.x = Math.cos(t * u.speed) * (u.r ?? 1.8);
      m.position.z = Math.sin(t * u.speed) * (u.r ?? 1.8) * 0.5;
      m.position.y = (u.y ?? 0) + Math.sin(t * u.speed) * 0.3;
    } else if (u.kind === 'snow') {
      const k = (t * u.speed + (u.phase ?? 0)) % 1;
      m.position.y = 3 - k * 3;
      m.position.x = (u.x0 ?? 0) + Math.sin(t + (u.phase ?? 0) * 9) * 0.15;
    } else if (u.kind === 'spin') {
      m.rotation.y = t * u.speed;
    } else if (u.kind === 'wave') {
      m.rotation.y = Math.sin(t * u.speed + (u.phase ?? 0)) * 0.35;
    } else if (u.kind === 'tile') {
      const k = Math.floor(t * u.speed + (u.phase ?? 0)) % DISCO.length;
      ((m as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setHex(DISCO[k]!);
    } else if (u.kind === 'fish') {
      const a = t * u.speed + (u.phase ?? 0);
      m.position.x = Math.sin(a) * 0.26;
      m.position.y = (u.base ?? 0) + Math.sin(a * 2.3) * 0.02;
      m.rotation.y = Math.cos(a) >= 0 ? 0 : Math.PI;
    } else if (u.kind === 'hand') {
      m.rotation.z = -(t * u.speed + (u.phase ?? 0));
    } else if (u.kind === 'pulse') {
      m.scale.setScalar(1 + Math.sin(t * u.speed) * 0.05);
    } else if (u.kind === 'beam') {
      m.rotation.z = (u.x0 ?? 0) + Math.sin(t * u.speed + (u.phase ?? 0)) * 0.4;
    }
  }
}
