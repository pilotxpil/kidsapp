import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { INK_HEX, hullGeometry, inkMaterial } from '../toon3d';

/**
 * Building blocks of Piko's 3D world: soft toon shading (like vinyl toys) with the ink outline of
 * the 2D stickers. One kit per GL context; materials and outlines are shared inside it.
 */
export type Kit = {
  toon: (color: number | string, extra?: THREE.MeshToonMaterialParameters) => THREE.MeshToonMaterial;
  flat: (color: number | string, extra?: THREE.MeshBasicMaterialParameters) => THREE.MeshBasicMaterial;
  /** Any geometry + outline. `smooth` skips the vertex merge when normals are already continuous. */
  part: (geo: THREE.BufferGeometry, mat: THREE.Material, outline?: number, smooth?: boolean) => THREE.Group;
  /** Ellipsoid. */
  ball: (mat: THREE.Material, rx: number, ry?: number, rz?: number, outline?: number, seg?: number) => THREE.Group;
  /** Rounded stick along y, centred. */
  stick: (mat: THREE.Material, r: number, len: number, outline?: number) => THREE.Group;
  /** Box with soft edges, centred. */
  block: (mat: THREE.Material, w: number, h: number, d: number, r?: number, outline?: number) => THREE.Group;
  /** Melt a node's still parts into two meshes (see `bake`). */
  bake: <T extends THREE.Object3D>(node: T) => T;
};

/** Two soft tones with a gentle edge between them. */
function softRamp(): THREE.DataTexture {
  const n = 32;
  const data = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1);
    const edge = THREE.MathUtils.smoothstep(x, 0.38, 0.62);
    const v = Math.round(255 * (0.56 + 0.34 * edge + 0.1 * THREE.MathUtils.smoothstep(x, 0.8, 1)));
    data.set([v, v, v, 255], i * 4);
  }
  const tex = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export function roundedBox(w: number, h: number, d: number, r: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const x = w / 2 - r;
  const y = h / 2 - r;
  const c = Math.min(r, x, y) * 0.9;
  s.moveTo(-x + c, -y);
  s.lineTo(x - c, -y);
  s.quadraticCurveTo(x, -y, x, -y + c);
  s.lineTo(x, y - c);
  s.quadraticCurveTo(x, y, x - c, y);
  s.lineTo(-x + c, y);
  s.quadraticCurveTo(-x, y, -x, y - c);
  s.lineTo(-x, -y + c);
  s.quadraticCurveTo(-x, -y, -x + c, -y);
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.01, d - r * 2), bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 4, curveSegments: 5 });
  g.center();
  return g;
}

export function makeKit(): Kit {
  const ramp = softRamp();
  const inks = new Map<number, THREE.Material>();
  const ink = (t: number) => {
    const k = Math.round(t * 1000);
    if (!inks.has(k)) {
      const m = inkMaterial(t);
      m.userData.ink = t;
      inks.set(k, m);
    }
    return inks.get(k)!;
  };
  const baked = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp });
  const bakedInk = new THREE.MeshBasicMaterial({ color: INK_HEX, side: THREE.BackSide });
  const part: Kit['part'] = (geo, mat, outline = 0.035, smooth = false) => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(geo, mat));
    if (outline > 0) g.add(new THREE.Mesh(smooth ? geo : hullGeometry(geo), ink(outline)));
    return g;
  };
  return {
    toon: (color, extra) => new THREE.MeshToonMaterial({ color, gradientMap: ramp, ...extra }),
    flat: (color, extra) => new THREE.MeshBasicMaterial({ color, ...extra }),
    part,
    ball: (mat, rx, ry = rx, rz = rx, outline = 0.035, seg = 24) => {
      const geo = new THREE.SphereGeometry(1, seg, Math.max(8, Math.round(seg * 0.7)));
      geo.scale(rx, ry, rz);
      return part(geo, mat, outline, true);
    },
    stick: (mat, r, len, outline = 0.03) => part(new THREE.CapsuleGeometry(r, len, 6, 14), mat, outline, true),
    block: (mat, w, h, d, r = 0.06, outline = 0.03) => part(roundedBox(w, h, d, r), mat, outline),
    bake: (node) => bake(node, baked, bakedInk),
  };
}

/** Keep a node (and everything under it) out of baking: it moves, hides or changes by itself. */
export function live<T extends THREE.Object3D>(o: T): T {
  o.userData.live = true;
  return o;
}

/**
 * Phones pay per draw call, and a toy is dozens of little parts. This merges every still, opaque
 * part under `node` into one vertex-coloured mesh plus one ink outline. Nodes marked `live` stay.
 */
function bake<T extends THREE.Object3D>(node: T, material: THREE.Material, inkMat: THREE.Material): T {
  const solid: THREE.BufferGeometry[] = [];
  const lines: THREE.BufferGeometry[] = [];
  const gone: THREE.Object3D[] = [];
  const v = new THREE.Vector3();
  const nrm = new THREE.Vector3();

  const visit = (o: THREE.Object3D, matrix: THREE.Matrix4) => {
    const mesh = o as THREE.Mesh;
    const mat = mesh.isMesh ? (mesh.material as THREE.MeshToonMaterial) : null;
    if (mat) {
      const t = mat.userData.ink as number | undefined;
      const plain = !mat.transparent && mat.side === THREE.FrontSide && !mat.map && mat.color;
      if (t != null || plain) {
        const src = mesh.geometry;
        const g = new THREE.BufferGeometry();
        const pos = src.getAttribute('position').clone() as THREE.BufferAttribute;
        const nor = src.getAttribute('normal').clone() as THREE.BufferAttribute;
        if (t != null) {
          for (let i = 0; i < pos.count; i++) {
            nrm.fromBufferAttribute(nor, i).normalize();
            v.fromBufferAttribute(pos, i).addScaledVector(nrm, t);
            pos.setXYZ(i, v.x, v.y, v.z);
          }
        }
        g.setAttribute('position', pos);
        g.setAttribute('normal', nor);
        const index = src.getIndex();
        g.setIndex(index ? Array.from(index.array) : Array.from({ length: pos.count }, (_, i) => i));
        if (t == null) {
          const c = mat.color.clone();
          if (mat.emissive && mat.emissiveIntensity) c.add(mat.emissive.clone().multiplyScalar(mat.emissiveIntensity * 0.5));
          const colors = new Float32Array(pos.count * 3);
          for (let i = 0; i < pos.count; i++) colors.set([Math.min(1, c.r), Math.min(1, c.g), Math.min(1, c.b)], i * 3);
          g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        }
        g.applyMatrix4(matrix);
        (t != null ? lines : solid).push(g);
        gone.push(mesh);
      }
    }
    for (const child of o.children) {
      if (child.userData.live) continue;
      child.updateMatrix();
      visit(child, matrix.clone().multiply(child.matrix));
    }
  };
  visit(node, new THREE.Matrix4());
  gone.forEach((o) => o.removeFromParent());
  if (solid.length) node.add(new THREE.Mesh(mergeGeometries(solid)!, material));
  if (lines.length) node.add(new THREE.Mesh(mergeGeometries(lines)!, inkMat));
  return node;
}

export const INK = INK_HEX;

/** Light rig shared by the pet stage and the games. */
export function addLights(scene: THREE.Scene) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0xcdbcff, 1.5));
  const sun = new THREE.DirectionalLight(0xffffff, 1.9);
  sun.position.set(2.5, 5, 4.5);
  scene.add(sun);
  return sun;
}

/** Darker / lighter shade of a colour, for bellies, stripes and insides. */
export function shade(color: number | string, amount: number): THREE.Color {
  const c = new THREE.Color(color);
  return amount >= 0 ? c.lerp(new THREE.Color(0xffffff), amount) : c.lerp(new THREE.Color(0x2a1550), -amount);
}

/** Free the GPU memory of everything under a node (used when a scene is rebuilt). */
export function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose?.();
  });
}
