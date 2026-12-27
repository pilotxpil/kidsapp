import * as THREE from 'three';
import { DIGIT_PATHS } from './digit-paths';
import type { Kit } from './kit';

const cache = new Map<number, THREE.ExtrudeGeometry>();

function digitGeometry(digit: number): THREE.ExtrudeGeometry {
  const done = cache.get(digit);
  if (done) return done;
  const path = new THREE.ShapePath();
  for (const [, op, args] of DIGIT_PATHS[digit]![1].matchAll(/([MLQCZ])([^MLQCZ]*)/g)) {
    const n = args!.trim() ? args!.trim().split(' ').map((v) => Number(v) / 100) : [];
    if (op === 'M') path.moveTo(n[0]!, n[1]!);
    else if (op === 'L') path.lineTo(n[0]!, n[1]!);
    else if (op === 'Q') path.quadraticCurveTo(n[0]!, n[1]!, n[2]!, n[3]!);
    else if (op === 'C') path.bezierCurveTo(n[0]!, n[1]!, n[2]!, n[3]!, n[4]!, n[5]!);
  }
  const geo = new THREE.ExtrudeGeometry(path.toShapes(), { depth: 0.06, bevelEnabled: false, curveSegments: 5 });
  cache.set(digit, geo);
  return geo;
}

/** A number in the app's font, centred, one unit high (narrower when it would pass `maxWidth`). */
export function buildNumber(kit: Kit, value: number, mat: THREE.Material, maxWidth: number): THREE.Group {
  const g = new THREE.Group();
  const digits = [...String(value)].map(Number);
  const width = digits.reduce((w, d) => w + DIGIT_PATHS[d]![0] / 100, 0);
  let x = -width / 2;
  for (const d of digits) {
    // a copy: scenes are disposed one by one, the cache stays
    const m = new THREE.Mesh(digitGeometry(d).clone(), mat);
    m.position.set(x, -0.5, 0);
    g.add(m);
    x += DIGIT_PATHS[d]![0] / 100;
  }
  g.scale.setScalar(Math.min(1, maxWidth / width));
  return kit.bake(g);
}
