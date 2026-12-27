import * as THREE from 'three';
import { gateQuestion, type GateQuestion } from '@kidsapp/shared';
import { buildNumber } from '../digits';
import type { GameOptions, GameStatus } from './base';
import { LANE, RunGame } from './run';

const COLORS = [0xff6fb5, 0xffb020, 0x35b4ff] as const;
const FIRST_Z = -40;

interface GateRow {
  q: GateQuestion;
  nodes: THREE.Object3D[];
  z: number;
  passed: boolean;
}

/** Run through the gate with the right answer. Same track as the runner, questions instead of obstacles. */
export class GatesGame extends RunGame {
  private gates: GateRow[] = [];
  private spare: THREE.Object3D[][] = [[], [], []];
  private numbers = new Map<number, THREE.Group>();
  private ink = this.kit.toon(0x241547);
  private right = 0;
  private combo = 0;

  constructor(opts: GameOptions) {
    super(opts);
    this.hearts = 3;
    this.row(FIRST_Z);
    this.nextRow = this.spacing() - (56 + FIRST_Z);
  }

  protected advance() {
    // only answers score
  }
  protected pace() {
    return Math.min(12, 6 + this.right * 0.16);
  }
  /** Seconds to think shrink slowly, from 5.6 down to 3.4. */
  protected spacing() {
    return this.pace() * Math.max(3.4, 5.6 - this.right * 0.07);
  }

  protected extraStatus(): Partial<GameStatus> {
    const next = this.gates.find((g) => !g.passed);
    return { hearts: this.hearts, maxHearts: 3, combo: this.combo, question: next?.q.text };
  }

  private gate(lane: number): THREE.Object3D {
    const free = this.spare[lane]!.pop();
    if (free) return free;
    return this.proto(`gate:${lane}`, () => {
      const g = new THREE.Group();
      const mat = this.kit.toon(COLORS[lane]!);
      for (const sx of [-1, 1]) {
        const post = this.kit.stick(mat, 0.07, 1.5, 0.03);
        post.position.set(sx * 0.55, 0.8, 0);
        g.add(post);
      }
      const frame = this.kit.block(mat, 1.24, 0.84, 0.2, 0.09, 0.035);
      frame.position.y = 2.0;
      const board = this.kit.block(this.kit.toon(0xffffff), 1.06, 0.66, 0.1, 0.05, 0);
      board.position.set(0, 2.0, 0.1);
      g.add(frame, board);
      return g;
    });
  }

  private numberNode(n: number): THREE.Object3D {
    let p = this.numbers.get(n);
    if (!p) {
      p = buildNumber(this.kit, n, this.ink, 1.75);
      this.numbers.set(n, p);
    }
    const node = p.clone();
    node.scale.multiplyScalar(0.54);
    return node;
  }

  protected row(z: number) {
    const q = gateQuestion(this.opts.grade ?? 2, Math.floor(this.right / 4));
    const nodes = q.options.map((n, lane) => {
      const g = new THREE.Group();
      const num = this.numberNode(n);
      num.position.set(0, 2.0, 0.16);
      const frame = this.gate(lane);
      g.add(frame, num);
      g.userData.frame = frame;
      g.position.set((lane - 1) * LANE, 0, z);
      this.scene.add(g);
      return g;
    });
    this.gates.push({ q, nodes, z, passed: false });
    // sparkles right after the gate leave time to choose the next one
    if (Math.random() < 0.75) this.line(Math.floor(Math.random() * 3), z - 5, 4);
  }

  protected after(move: number) {
    for (let i = this.gates.length - 1; i >= 0; i--) {
      const g = this.gates[i]!;
      g.z += move;
      for (const n of g.nodes) n.position.z = g.z;
      if (!g.passed && g.z >= 0) this.pass(g);
      if (g.z > 8) {
        g.nodes.forEach((n, lane) => {
          n.removeFromParent();
          this.spare[lane]!.push(n.userData.frame as THREE.Object3D);
        });
        this.gates.splice(i, 1);
      }
    }
  }

  private pass(g: GateRow) {
    g.passed = true;
    const lane = Math.max(0, Math.min(2, Math.round(this.x / LANE) + 1));
    const at = new THREE.Vector3(this.x, 1.2, 0.2);
    if (g.q.options[lane] === g.q.answer) {
      this.right += 1;
      this.combo += 1;
      this.score += 10 + Math.min(5, this.combo - 1);
      this.burst(at, 14, 4);
      this.hooks.haptic('tap');
      this.hooks.sfx(this.combo % 5 === 0 ? 'star4' : 'star3', 0.8);
      if (this.combo % 5 === 0) this.hooks.shout(`${this.combo} ברצף! 🔥`);
      this.pushStatus();
      return;
    }
    this.combo = 0;
    if (!this.blockHit()) {
      this.hearts -= 1;
      this.anim.play('hurt');
      this.safe = 1.2;
      this.hooks.shout(`⁦${g.q.text} = ${g.q.answer}⁩`);
      if (this.hearts <= 0) {
        this.anim.loop = 'sad';
        this.finish(1.6);
        return;
      }
      this.hooks.sfx('error', 0.7);
    }
    this.pushStatus();
  }
}
