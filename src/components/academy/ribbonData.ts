import { clamp, lerp } from "../../lib/spring";

/**
 * A protein ribbon whose fold is described by the direction its axis points at
 * every step along the chain. Scaling those directions down to zero unwinds the
 * fold into a straight axis, so it opens the way a real chain would instead of
 * passing through itself.
 *
 * Coordinates are right-handed: x right, y up, z towards the viewer. The coil
 * runs from N towards B around T, which makes every helix right-handed.
 */
export const PIECES = 216;
const SUB = 3;
const COUNT = PIECES * SUB;
/* Turns of the coil in the fold, and in the plain helix. */
const TURNS = [12, 8];

type Segment = { length: number; coil: boolean; yaw: number; pitch: number };

/* yaw and pitch are totals reached by the end of the segment, in degrees. */
const FOLD: Segment[] = [
  { length: 0.2, coil: true, yaw: 28, pitch: 16 },
  { length: 0.075, coil: false, yaw: 205, pitch: -14 },
  { length: 0.21, coil: true, yaw: 218, pitch: -12 },
  { length: 0.075, coil: false, yaw: 62, pitch: 20 },
  { length: 0.18, coil: true, yaw: 48, pitch: 14 },
  { length: 0.07, coil: false, yaw: -128, pitch: -24 },
  { length: 0.19, coil: true, yaw: -140, pitch: -16 },
  { length: 0.075, coil: false, yaw: 10, pitch: 30 },
  { length: 0.2, coil: true, yaw: 24, pitch: 18 },
];

const smooth = (t: number) => t * t * (3 - 2 * t);

type Step = { yaw: number; pitch: number; coil: number; turn: number };

const STEPS: Step[] = (() => {
  const total = FOLD.reduce((sum, s) => sum + s.length, 0);
  const steps: Step[] = [];
  for (let i = 0; i <= COUNT; i++) {
    let along = (i / COUNT) * total;
    let index = 0;
    while (index < FOLD.length - 1 && along > FOLD[index].length) {
      along -= FOLD[index].length;
      index++;
    }
    const segment = FOLD[index];
    const before = FOLD[index - 1] ?? { yaw: 10, pitch: 4 };
    const t = clamp(along / segment.length, 0, 1);
    const ease = segment.coil ? t : smooth(t);
    // Coils open and close over a short stretch where they meet a loop.
    const edge = segment.length * t;
    const left = index === 0 ? 1 : clamp(edge / 0.022, 0, 1);
    const right =
      index === FOLD.length - 1 ? 1 : clamp((segment.length - edge) / 0.022, 0, 1);
    steps.push({
      yaw: (lerp(before.yaw, segment.yaw, ease) * Math.PI) / 180,
      pitch: (lerp(before.pitch, segment.pitch, ease) * Math.PI) / 180,
      coil: segment.coil ? smooth(Math.min(left, right)) : 0,
      turn: 0,
    });
  }
  for (let i = 1; i <= COUNT; i++) {
    steps[i].turn = steps[i - 1].turn + 0.12 + steps[i].coil;
  }
  const sum = steps[COUNT].turn;
  for (const step of steps) step.turn /= sum;
  return steps;
})();

export type Piece = {
  fill: string;
  edges: string;
  /** The outer face of the ribbon is towards the viewer. */
  outer: boolean;
  /** Extra outline that keeps a narrow loop reading as a cord. */
  cord: number;
  z: number;
};

/** Build the ribbon. `k` is 0 for the full fold and 1 for one plain helix. */
export function ribbon(k: number, width: number, height: number): Piece[] {
  const c = clamp(k, 0, 1);
  const s = 1 - k;
  const length = lerp(1130, 440, k);
  const step = length / COUNT;
  const view = lerp(0.1, -0.42, k);
  const tilt = lerp(0.3, 0.16, k);
  const cv = Math.cos(view);
  const sv = Math.sin(view);
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  const turnBy = (x: number, y: number, z: number): [number, number, number] => {
    const x1 = x * cv + z * sv;
    const z1 = -x * sv + z * cv;
    return [x1, y * ct - z1 * st, y * st + z1 * ct];
  };

  const ax: number[] = [];
  const ay: number[] = [];
  const bx: number[] = [];
  const by: number[] = [];
  const oz: number[] = [];
  const mz: number[] = [];
  let x = 0;
  let y = 0;
  let z = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (let i = 0; i <= COUNT; i++) {
    const p = STEPS[i];
    const yaw = p.yaw * s;
    const pitch = p.pitch * s;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const T = [cp * cy, cp * sy, sp];
    const N = [-sy, cy, 0];
    const B = [-sp * cy, -sp * sy, cp];
    x += T[0] * step;
    y += T[1] * step;
    z += T[2] * step;

    const phase = 2 * Math.PI * lerp(TURNS[0], TURNS[1], c) * lerp(p.turn, i / COUNT, c) + 0.6;
    const radius = lerp(2 + 25 * p.coil, 62, k);
    const cn = Math.cos(phase);
    const cb = Math.sin(phase);
    const out = [
      N[0] * cn + B[0] * cb,
      N[1] * cn + B[1] * cb,
      N[2] * cn + B[2] * cb,
    ];
    const px = x + out[0] * radius;
    const py = y + out[1] * radius;
    const pz = z + out[2] * radius;

    // In a coil the ribbon lies along the axis; in a loop it is a narrow cord.
    const flat = Math.max(p.coil, c);
    const half = lerp(3 + 6.5 * p.coil, 13.5, k);
    const w = [
      T[0] * flat + B[0] * (1 - flat),
      T[1] * flat + B[1] * (1 - flat),
      T[2] * flat + B[2] * (1 - flat),
    ];
    const l = (Math.hypot(w[0], w[1], w[2]) || 1) / half;
    const a = turnBy(px - w[0] / l, py - w[1] / l, pz - w[2] / l);
    const b = turnBy(px + w[0] / l, py + w[1] / l, pz + w[2] / l);
    ax.push(a[0]);
    ay.push(-a[1]);
    bx.push(b[0]);
    by.push(-b[1]);
    oz.push(turnBy(out[0], out[1], out[2])[2]);
    mz.push((a[2] + b[2]) / 2);
    minX = Math.min(minX, a[0], b[0]);
    maxX = Math.max(maxX, a[0], b[0]);
    minY = Math.min(minY, -a[1], -b[1]);
    maxY = Math.max(maxY, -a[1], -b[1]);
  }

  // Fill the frame at every stage. A soft minimum avoids a visible kink.
  const fx = width / (maxX - minX);
  const fy = height / (maxY - minY);
  const scale = (fx ** -6 + fy ** -6) ** (-1 / 6);
  const mx = (minX + maxX) / 2;
  const my = (minY + maxY) / 2;
  const X = (v: number) => ((v - mx) * scale).toFixed(1);
  const Y = (v: number) => ((v - my) * scale).toFixed(1);

  const pieces: Piece[] = [];
  for (let j = 0; j < PIECES; j++) {
    const i = j * SUB;
    let there = "";
    let back = "";
    let near = "";
    let far = "";
    // The fill runs one step into its neighbours, so joins never show.
    const start = Math.max(0, i - 1);
    const end = Math.min(COUNT, i + SUB + 1);
    for (let q = start; q <= end; q++) {
      const p1 = `${X(ax[q])} ${Y(ay[q])}`;
      const p2 = `${X(bx[q])} ${Y(by[q])}`;
      there += there ? `L${p1}` : p1;
      back = back ? `${p2}L${back}` : p2;
      if (q >= i && q <= i + SUB) {
        near += near ? `L${p1}` : p1;
        far += far ? `L${p2}` : p2;
      }
    }
    const mid = i + 1;
    pieces.push({
      fill: `M${there}L${back}Z`,
      edges: `M${near}M${far}`,
      outer: oz[mid] > 0 || (STEPS[mid].coil < 0.35 && c < 0.3),
      cord: lerp(5.5, 0.8, Math.max(STEPS[mid].coil, c)) * Math.max(0.8, scale),
      z: mz[mid],
    });
  }
  return pieces.sort((p, q) => p.z - q.z);
}
