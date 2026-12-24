import * as THREE from 'three';
import type { PetRankId } from '@kidsapp/shared';
import { glowTexture, starGeometry } from '../toon3d';
import type { Kit } from './kit';

/** The glow of the legend ranks: a halo behind the pet, a ring at its feet and orbiting bits. */
export interface Aura {
  node: THREE.Group;
  update: (t: number) => void;
}

const LOOK: Record<PetRankId, { halo: number; colors: number[]; bits: number; bit: 'star' | 'flame' | 'crystal' | 'bolt' | 'ball' }> = {
  legend: { halo: 0xffe27a, colors: [0xffd23f, 0xfff3b0], bits: 5, bit: 'star' },
  fire: { halo: 0xff8a3d, colors: [0xff5a1f, 0xffb52e, 0xffe066], bits: 10, bit: 'flame' },
  ice: { halo: 0x9be8ff, colors: [0x9be8ff, 0xffffff, 0x5fbcff], bits: 7, bit: 'crystal' },
  thunder: { halo: 0xb59bff, colors: [0xffe84a, 0xc9b3ff], bits: 6, bit: 'bolt' },
  rainbow: { halo: 0xffb3e0, colors: [0xff5d6c, 0xff9f45, 0xffd84a, 0x5fd68a, 0x4fb6ff, 0x9b7bff], bits: 12, bit: 'ball' },
  cosmic: { halo: 0x8f7bff, colors: [0xffffff, 0x8fd3ff, 0xff8fe0, 0xffe27a], bits: 14, bit: 'star' },
};

export function buildAura(kit: Kit, rank: PetRankId): Aura {
  const look = LOOK[rank];
  const node = new THREE.Group();
  const glow = glowTexture(64);
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 4.2), new THREE.MeshBasicMaterial({ map: glow, color: look.halo, transparent: true, opacity: 0.6, depthWrite: false }));
  halo.position.set(0, 1, -0.75);
  node.add(halo);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.035, 8, 48), kit.flat(look.colors[0]!, { transparent: true, opacity: 0.9 }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.04;
  node.add(ring);

  const geo = (): THREE.BufferGeometry => {
    switch (look.bit) {
      case 'flame':
        return new THREE.SphereGeometry(0.07, 8, 6).scale(1, 1.5, 1);
      case 'crystal':
        return new THREE.OctahedronGeometry(0.08, 0).scale(1, 1.7, 1);
      case 'bolt': {
        const s = new THREE.Shape();
        [[0.02, 0.16], [-0.08, -0.02], [-0.01, -0.02], [-0.04, -0.17], [0.08, 0.03], [0.01, 0.03], [0.07, 0.16]].forEach(([x, y], i) => (i ? s.lineTo(x!, y!) : s.moveTo(x!, y!)));
        return new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false });
      }
      case 'ball':
        return new THREE.SphereGeometry(0.065, 10, 8);
      default:
        return starGeometry(0.075, 0.036, 0.02, { thickness: 0.01, size: 0.01, segments: 1 });
    }
  };
  const shape = geo();
  const outlined = look.bit === 'crystal' || look.bit === 'bolt';
  const bits = Array.from({ length: look.bits }, (_, i) => {
    const mat = kit.flat(look.colors[i % look.colors.length]!);
    const b: THREE.Object3D = outlined ? kit.part(shape, mat, 0.016) : new THREE.Mesh(shape, mat);
    node.add(b);
    return b;
  });

  return {
    node,
    update: (t) => {
      (halo.material as THREE.MeshBasicMaterial).opacity = 0.5 + Math.sin(t * 2) * 0.1;
      halo.scale.setScalar(1 + Math.sin(t * 1.6) * 0.04);
      ring.scale.setScalar(1 + Math.sin(t * 2.2) * 0.03);
      bits.forEach((b, i) => {
        const p = i / bits.length;
        if (look.bit === 'flame') {
          const k = (t * 0.55 + p * 3.7) % 1;
          const a = p * Math.PI * 2 + t * 0.4;
          b.position.set(Math.cos(a) * (0.95 - k * 0.25), k * 1.9, Math.sin(a) * (0.8 - k * 0.2));
          b.scale.setScalar((1 - k) * 1.3);
        } else if (look.bit === 'bolt') {
          const a = p * Math.PI * 2 + t * 0.7;
          b.position.set(Math.cos(a) * 1.15, 1 + Math.sin(t * 2 + i * 2) * 0.55, Math.sin(a) * 0.75);
          b.visible = Math.sin(t * 9 + i * 2.3) > -0.55;
        } else {
          const a = p * Math.PI * 2 + t * (rank === 'cosmic' ? 0.5 + (i % 3) * 0.2 : 0.8);
          const r = rank === 'cosmic' ? 1 + (i % 3) * 0.16 : 1.1;
          const y = rank === 'rainbow' ? 1 + Math.sin(a * 2 + t) * 0.45 : 0.35 + (i % 4) * 0.45 + Math.sin(t * 1.5 + i) * 0.12;
          b.position.set(Math.cos(a) * r, y, Math.sin(a) * r * 0.7);
          b.rotation.set(0, t * 2 + i, t + i);
          b.scale.setScalar(0.8 + 0.35 * Math.sin(t * 3 + i * 1.9));
        }
      });
    },
  };
}
