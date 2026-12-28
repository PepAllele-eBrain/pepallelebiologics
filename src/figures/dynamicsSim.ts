/**
 * A small coarse-grained protein: one bead per residue at the alpha carbon,
 * folded as a three-helix bundle. Coordinates are in angstroms, right-handed,
 * with y up and z towards the viewer. Native contacts are read from the folded
 * structure and thermal noise scales with the square root of temperature.
 */
const HELIX = 12;
const LOOP = 3;
export const COUNT = HELIX * 3 + LOOP * 2;
const DT = 0.03;
const FRICTION = 0.55;
const MAX_SPEED = 26;
const HAND_SPEED = 60;

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: V3): V3 => {
  const n = Math.hypot(...a) || 1;
  return [a[0] / n, a[1] / n, a[2] / n];
};

/** 1 inside a helix, 0 in a loop. */
export const IN_HELIX = Array.from({ length: COUNT }, (_, i) =>
  i % (HELIX + LOOP) < HELIX ? 1 : 0,
);

function helix(centre: V3, axis: V3, phase: number): V3[] {
  const u = unit(axis);
  const e1 = unit(cross(u, [0, 0, 1]));
  const e2 = cross(u, e1);
  return Array.from({ length: HELIX }, (_, k) => {
    const a = phase + (k * 100 * Math.PI) / 180;
    const rise = 1.5 * (k - (HELIX - 1) / 2);
    return [0, 1, 2].map(
      (d) => centre[d] + u[d] * rise + 2.3 * (Math.cos(a) * e1[d] + Math.sin(a) * e2[d]),
    ) as V3;
  });
}

function loop(from: V3, to: V3, bulge: V3): V3[] {
  return Array.from({ length: LOOP }, (_, k) => {
    const t = (k + 1) / (LOOP + 1);
    const lift = 4 * t * (1 - t);
    return [0, 1, 2].map(
      (d) => from[d] + (to[d] - from[d]) * t + bulge[d] * lift,
    ) as V3;
  });
}

function build(): Float64Array {
  const a = helix([-9.6, -1.2, -1.5], [0.24, 1, 0.1], 0.4);
  const b = helix([0, 0.4, 2.6], [0.12, -1, 0.12], 2.2);
  const c = helix([9.6, 0.6, -1.5], [-0.24, 1, -0.1], 1.2);
  const chain = [
    ...a,
    ...loop(a[HELIX - 1], b[0], [0.5, 4.6, 1]),
    ...b,
    ...loop(b[HELIX - 1], c[0], [-0.5, -4.6, 1]),
    ...c,
  ];
  // A slight tilt in the plane of the page, so the bundle fills the frame.
  const turn = -0.2;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const p = new Float64Array(COUNT * 3);
  chain.forEach(([x, y, z], i) => {
    p[i * 3] = x * cos - y * sin;
    p[i * 3 + 1] = x * sin + y * cos;
    p[i * 3 + 2] = z;
  });
  // Even out the bond lengths across the loops.
  for (let n = 0; n < 400; n++) {
    for (let i = 0; i < COUNT - 1; i++) {
      const d = sub(at(p, i + 1), at(p, i));
      const r = Math.hypot(...d);
      const wa = IN_HELIX[i] ? 0.02 : 0.5;
      const wb = IN_HELIX[i + 1] ? 0.02 : 0.5;
      const g = (0.5 * (r - 3.8)) / r;
      for (let k = 0; k < 3; k++) {
        p[i * 3 + k] += d[k] * g * wa;
        p[i * 3 + 3 + k] -= d[k] * g * wb;
      }
    }
  }
  centre(p);
  return p;
}

const at = (p: Float64Array, i: number): V3 => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];

function centre(p: Float64Array) {
  for (let k = 0; k < 3; k++) {
    let m = 0;
    for (let i = 0; i < COUNT; i++) m += p[i * 3 + k];
    m /= COUNT;
    for (let i = 0; i < COUNT; i++) p[i * 3 + k] -= m;
  }
}

const NATIVE = build();

type Pair = { i: number; j: number; r0: number; k: number; width: number; native: boolean };
const PAIRS: Pair[] = [];
for (let i = 0; i < COUNT; i++) {
  for (let j = i + 1; j < COUNT; j++) {
    const r0 = Math.hypot(...sub(at(NATIVE, i), at(NATIVE, j)));
    const gap = j - i;
    if (gap === 1) PAIRS.push({ i, j, r0, k: 90, width: 1e6, native: true });
    else if (gap === 2) PAIRS.push({ i, j, r0, k: 16, width: 3, native: true });
    else if (r0 < 10.5)
      PAIRS.push({ i, j, r0, k: gap <= 4 ? 7 : 1.7, width: gap <= 4 ? 2.4 : 3.2, native: true });
    else PAIRS.push({ i, j, r0: 4.6, k: 12, width: 0, native: false });
  }
}

/* Handedness: the signed volume of each run of four residues in a helix.
   Distances alone cannot tell a right-handed helix from its mirror image. */
const HAND: { i: number; c0: number }[] = [];
const volume = (p: Float64Array, i: number) => {
  const a = sub(at(p, i + 1), at(p, i));
  const b = sub(at(p, i + 2), at(p, i + 1));
  const c = sub(at(p, i + 3), at(p, i + 2));
  const bc = cross(b, c);
  return { a, b, c, bc, v: a[0] * bc[0] + a[1] * bc[1] + a[2] * bc[2] };
};
for (let i = 0; i + 3 < COUNT; i++) HAND.push({ i, c0: volume(NATIVE, i).v });

export type Sim = {
  p: Float64Array;
  v: Float64Array;
  f: Float64Array;
  /** Orientation of the live structure relative to the start, as a quaternion. */
  q: [number, number, number, number];
  rmsd: number;
  /** The bead being held, and where it is held in the plane of the page. */
  held: { bead: number; x: number; y: number } | null;
};

export const createSim = (): Sim => ({
  p: NATIVE.slice(),
  v: new Float64Array(COUNT * 3),
  f: new Float64Array(COUNT * 3),
  q: [1, 0, 0, 0],
  rmsd: 0,
  held: null,
});

let spare: number | null = null;
function gaussian() {
  if (spare !== null) {
    const g = spare;
    spare = null;
    return g;
  }
  const r = Math.sqrt(-2 * Math.log(1 - Math.random()));
  const a = 2 * Math.PI * Math.random();
  spare = r * Math.sin(a);
  return r * Math.cos(a);
}

/** Rotate a start coordinate by the current orientation. */
function rotated(q: Sim["q"], x: number, y: number, z: number): V3 {
  const [w, a, b, c] = q;
  const tx = 2 * (b * z - c * y);
  const ty = 2 * (c * x - a * z);
  const tz = 2 * (a * y - b * x);
  return [x + w * tx + b * tz - c * ty, y + w * ty + c * tx - a * tz, z + w * tz + a * ty - b * tx];
}

export type Walls = { x0: number; x1: number; y0: number; y1: number };

/** Advance by one fixed step. `heat` is thermal energy in simulation units. */
export function step(sim: Sim, heat: number, walls?: Walls) {
  const { p, v, f, held } = sim;
  f.fill(0);
  for (const { i, j, r0, k, width, native } of PAIRS) {
    const a = i * 3;
    const b = j * 3;
    const dx = p[b] - p[a];
    const dy = p[b + 1] - p[a + 1];
    const dz = p[b + 2] - p[a + 2];
    const r2 = dx * dx + dy * dy + dz * dz;
    if (!native && r2 > r0 * r0) continue;
    const r = Math.sqrt(r2) || 1e-6;
    const x = r - r0;
    // Contacts weaken once pulled past their width, with a faint tail that
    // always leads the chain home.
    const s = x / width;
    const force = native
      ? x > 0
        ? (k * x) / (1 + s * s) + 0.3 * Math.min(1, s)
        : k * x
      : k * x;
    const g = force / r;
    f[a] += dx * g;
    f[a + 1] += dy * g;
    f[a + 2] += dz * g;
    f[b] -= dx * g;
    f[b + 1] -= dy * g;
    f[b + 2] -= dz * g;
  }

  for (const { i, c0 } of HAND) {
    const { a, b, c, bc, v: vol } = volume(p, i);
    const g = Math.max(-0.4, Math.min(0.4, 0.012 * (c0 - vol)));
    const ca = cross(c, a);
    const ab = cross(a, b);
    for (let k = 0; k < 3; k++) {
      f[i * 3 + k] -= g * bc[k];
      f[i * 3 + 3 + k] += g * (bc[k] - ca[k]);
      f[i * 3 + 6 + k] += g * (ca[k] - ab[k]);
      f[i * 3 + 9 + k] += g * ab[k];
    }
  }

  // Keep the whole molecule facing the viewer near the middle of the frame.
  // Both terms act on the body as a whole, so they do not hold the fold.
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (let i = 0; i < COUNT; i++) {
    cx += p[i * 3];
    cy += p[i * 3 + 1];
    cz += p[i * 3 + 2];
  }
  cx /= COUNT;
  cy /= COUNT;
  cz /= COUNT;
  const drag = Math.exp(-FRICTION * DT);
  const kick = Math.sqrt(heat * (1 - drag * drag));
  for (let i = 0; i < COUNT; i++) {
    const a = i * 3;
    const n = rotated(sim.q, NATIVE[a], NATIVE[a + 1], NATIVE[a + 2]);
    f[a] += 0.16 * (NATIVE[a] - n[0]) - 0.35 * cx;
    f[a + 1] += 0.16 * (NATIVE[a + 1] - n[1]) - 0.35 * cy;
    f[a + 2] += 0.16 * (NATIVE[a + 2] - n[2]) - 0.35 * cz;
    if (walls) {
      const { x0, x1, y0, y1 } = walls;
      f[a] += 5 * (Math.max(0, x0 - p[a]) - Math.max(0, p[a] - x1));
      f[a + 1] += 5 * (Math.max(0, y0 - p[a + 1]) - Math.max(0, p[a + 1] - y1));
    }
    for (let k = a; k < a + 3; k++) {
      v[k] = (v[k] + f[k] * DT) * drag + (heat > 0 ? kick * gaussian() : 0);
      v[k] = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, v[k]));
    }
    if (held?.bead === i) {
      v[a] = Math.max(-HAND_SPEED, Math.min(HAND_SPEED, (held.x - p[a]) / DT));
      v[a + 1] = Math.max(-HAND_SPEED, Math.min(HAND_SPEED, (held.y - p[a + 1]) / DT));
    }
    p[a] += v[a] * DT;
    p[a + 1] += v[a + 1] * DT;
    p[a + 2] += v[a + 2] * DT;
  }
}

/**
 * RMSD against the start after removing translation and rotation, using the
 * quaternion form of the superposition (Horn). Also refreshes the orientation.
 */
export function measure(sim: Sim) {
  const { p } = sim;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (let i = 0; i < COUNT; i++) {
    cx += p[i * 3];
    cy += p[i * 3 + 1];
    cz += p[i * 3 + 2];
  }
  cx /= COUNT;
  cy /= COUNT;
  cz /= COUNT;
  const s = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  let e = 0;
  for (let i = 0; i < COUNT; i++) {
    const n = at(NATIVE, i);
    const m = [p[i * 3] - cx, p[i * 3 + 1] - cy, p[i * 3 + 2] - cz];
    for (let a = 0; a < 3; a++) {
      e += n[a] * n[a] + m[a] * m[a];
      for (let b = 0; b < 3; b++) s[a * 3 + b] += n[a] * m[b];
    }
  }
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz] = s;
  const half = e / 2;
  const m = [
    [xx + yy + zz + half, yz - zy, zx - xz, xy - yx],
    [yz - zy, xx - yy - zz + half, xy + yx, zx + xz],
    [zx - xz, xy + yx, yy - xx - zz + half, yz + zy],
    [xy - yx, zx + xz, yz + zy, zz - xx - yy + half],
  ];
  let q = sim.q;
  let top = 0;
  for (let n = 0; n < 24; n++) {
    const next = m.map((row) => row[0] * q[0] + row[1] * q[1] + row[2] * q[2] + row[3] * q[3]);
    top = Math.hypot(...next) || 1;
    q = next.map((c) => c / top) as Sim["q"];
  }
  sim.q = q;
  sim.rmsd = Math.sqrt(Math.max(0, (e - 2 * (top - half)) / COUNT));
}
