/** Questions of the gates game (2.9): three answers, one right, by school grade and how far the kid got. */

export interface GateQuestion {
  /** Written left to right: "7 × 8". */
  text: string;
  answer: number;
  /** One per lane, left to right. */
  options: [number, number, number];
}

type Rnd = () => number;
const int = (r: Rnd, a: number, b: number) => a + Math.floor(r() * (b - a + 1));

/** `level` grows by one every few right answers. Answers are whole numbers from 0 to 999. */
function make(grade: number, level: number, r: Rnd): { text: string; answer: number; near: number } {
  const g = Math.max(1, Math.min(6, Math.round(grade)));
  const l = Math.max(0, Math.min(6, level));
  const add = (max: number) => {
    const sum = int(r, Math.max(2, Math.floor(max / 3)), max);
    const a = int(r, 1, sum - 1);
    return { text: `${a} + ${sum - a}`, answer: sum, near: max > 20 ? 10 : 1 };
  };
  const sub = (max: number) => {
    const a = int(r, Math.max(2, Math.floor(max / 3)), max);
    const b = int(r, 1, a);
    return { text: `${a} − ${b}`, answer: a - b, near: max > 20 ? 10 : 1 };
  };
  const mul = (maxA: number, maxB: number) => {
    const a = int(r, 2, maxA);
    const b = int(r, 2, maxB);
    return { text: `${a} × ${b}`, answer: a * b, near: a };
  };
  const div = (max: number) => {
    const b = int(r, 2, max);
    const q = int(r, 2, 10);
    return { text: `${b * q} ÷ ${b}`, answer: q, near: 1 };
  };
  const order = () => {
    const a = int(r, 2, 12);
    const b = int(r, 2, 9);
    const c = int(r, 2, 9);
    return r() < 0.5 || a > b * c
      ? { text: `${a} + ${b} × ${c}`, answer: a + b * c, near: b }
      : { text: `${b} × ${c} − ${a}`, answer: b * c - a, near: b };
  };
  const percent = () => {
    const p = [10, 20, 25, 50, 75][int(r, 0, 4)]!;
    const base = int(r, 1, 10) * 20;
    return { text: `${p}% × ${base}`, answer: (base * p) / 100, near: 5 };
  };
  const roll = r();
  switch (g) {
    case 1:
      return roll < 0.6 || l === 0 ? add(6 + l * 2) : sub(6 + l * 2);
    case 2:
      return roll < 0.5 ? add(20 + l * 13) : sub(20 + l * 13);
    case 3:
      return roll < 0.6 ? mul(Math.min(10, 4 + l), 10) : roll < 0.8 ? add(60 + l * 40) : sub(60 + l * 40);
    case 4:
      return roll < 0.45 ? mul(10, 10) : roll < 0.8 ? div(10) : l > 2 ? mul(9, 20) : add(200 + l * 80);
    case 5:
      return roll < 0.35 ? mul(12, 12) : roll < 0.6 ? div(12) : roll < 0.8 || l < 2 ? mul(9, 25) : order();
    default:
      return roll < 0.35 ? order() : roll < 0.6 ? percent() : roll < 0.8 ? mul(12, 25) : div(12);
  }
}

export function gateQuestion(grade: number, level: number, random: Rnd = Math.random): GateQuestion {
  const q = make(grade, level, random);
  const wrong = new Set<number>();
  // Mistakes kids really make: one off, a neighbour in the times table, ten off.
  const steps = [q.near, -q.near, 1, -1, 2, -2, 10, -10, 3];
  for (let i = steps.length - 1; i > 0; i--) {
    const j = int(random, 0, i);
    [steps[i], steps[j]] = [steps[j]!, steps[i]!];
  }
  for (const s of steps) {
    const n = q.answer + s;
    if (n >= 0 && n <= 999 && n !== q.answer) wrong.add(n);
    if (wrong.size === 2) break;
  }
  const options = [...wrong] as number[];
  options.splice(int(random, 0, 2), 0, q.answer);
  return { text: q.text, answer: q.answer, options: options as GateQuestion['options'] };
}
