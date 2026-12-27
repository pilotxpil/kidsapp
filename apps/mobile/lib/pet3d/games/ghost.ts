import * as THREE from 'three';
import { GHOST_STEP } from '@kidsapp/shared';
import { PetAnimator } from '../anim';
import { buildPet, type CharLook } from '../characters';
import { makeKit } from '../kit';

export interface GhostRun {
  name: string;
  look: CharLook;
  /** GHOST_STEP samples of [distance ×10, x ×100, y ×100]. */
  trace: number[];
}

/** A sibling's earlier run, replayed as a see-through pet on the same course. */
export class Ghost {
  readonly node = new THREE.Group();
  readonly name: string;
  /** Where their run ended. */
  readonly goal: number;
  dist = 0;
  private anim: PetAnimator;
  private trace: number[];
  private count: number;

  constructor(run: GhostRun, size: number) {
    this.name = run.name;
    this.trace = run.trace;
    this.count = Math.floor(run.trace.length / 3);
    this.goal = this.count ? run.trace[(this.count - 1) * 3]! / 10 : 0;
    // Its own kit, so fading its materials doesn't touch the kid's pet.
    const rig = buildPet(makeKit(), { ...run.look, stage: Math.max(1, run.look.stage) });
    rig.root.scale.setScalar(1);
    rig.root.traverse((o) => {
      const m = o as THREE.Mesh;
      const mat = m.material as THREE.MeshToonMaterial | undefined;
      if (!mat) return;
      if (mat.side === THREE.BackSide) {
        m.visible = false; // no ink on a ghost
        return;
      }
      mat.transparent = true;
      mat.opacity = Math.min(mat.opacity, 0.5);
      m.renderOrder = 2;
    });
    this.anim = new PetAnimator(rig);
    this.anim.loop = 'idle';
    this.node.add(rig.root);
    this.node.scale.setScalar(size);
    this.node.rotation.y = Math.PI;
    this.node.position.set(0, 0, -1.4);
  }

  private at(i: number, k: number): number {
    return this.trace[Math.min(this.count - 1, i) * 3 + k] ?? 0;
  }

  update(seconds: number, myDist: number, dt: number) {
    if (!this.count) return;
    const s = seconds / GHOST_STEP;
    const i = Math.floor(s);
    const f = s - i;
    const mix = (k: number) => this.at(i, k) + (this.at(i + 1, k) - this.at(i, k)) * f;
    const over = i >= this.count - 1;
    this.dist = mix(0) / 10;
    const y = mix(2) / 100;
    const z = myDist - this.dist;
    // nudged back a little while side by side, so it never hides the kid's own pet
    this.node.position.set(mix(1) / 100, y, z - 0.9 * Math.max(0, 1 - Math.abs(z)));
    this.node.visible = z < 4.5 && z > -60;
    this.anim.loop = over ? 'sad' : y > 0.05 ? 'air' : 'run';
    this.anim.update(dt);
  }
}
