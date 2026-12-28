export type Pt = { x: number; y: number };
export type Anchor = "start" | "middle" | "end";
type Cubic = [Pt, Pt, Pt, Pt];

export type Route = {
  /** SVG path for the trunk followed by this branch. */
  d: string;
  /** Samples, evenly spaced along the curve. */
  points: Pt[];
  length: number;
};

export type Geometry = {
  width: number;
  height: number;
  ball: number;
  hit: number;
  /** Width of the track. */
  track: number;
  /** Radius of the dock at the end of each branch. */
  dock: number;
  fork: number;
  routes: Route[];
  trunk: string;
  start: { label: Pt; anchor: Anchor };
  stations: { at: number; label: Pt; anchor: Anchor }[];
  ends: { dock: Pt; glyph: Pt; label: Pt; anchor: Anchor; stacked: boolean }[];
  /** Where the ball waits before anyone touches it. */
  rest: number;
};

const p = (x: number, y: number): Pt => ({ x, y });
const STEP = 3;

function sample(curves: Cubic[]) {
  const fine: Pt[] = [];
  for (const [a, b, c, d] of curves) {
    for (let i = fine.length ? 1 : 0; i <= 240; i++) {
      const t = i / 240;
      const u = 1 - t;
      const k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      fine.push(
        p(
          k[0] * a.x + k[1] * b.x + k[2] * c.x + k[3] * d.x,
          k[0] * a.y + k[1] * b.y + k[2] * c.y + k[3] * d.y,
        ),
      );
    }
  }
  const sums = [0];
  for (let i = 1; i < fine.length; i++) {
    sums.push(
      sums[i - 1] + Math.hypot(fine[i].x - fine[i - 1].x, fine[i].y - fine[i - 1].y),
    );
  }
  const length = sums[sums.length - 1];
  const count = Math.round(length / STEP);
  const points: Pt[] = [];
  let j = 0;
  for (let i = 0; i <= count; i++) {
    const s = (i / count) * length;
    while (j < fine.length - 2 && sums[j + 1] < s) j++;
    const t = (s - sums[j]) / (sums[j + 1] - sums[j] || 1);
    points.push(
      p(
        fine[j].x + (fine[j + 1].x - fine[j].x) * t,
        fine[j].y + (fine[j + 1].y - fine[j].y) * t,
      ),
    );
  }
  return { points, length };
}

const draw = (curves: Cubic[]) =>
  `M${curves[0][0].x} ${curves[0][0].y}` +
  curves
    .map(([, b, c, d]) => `C${b.x} ${b.y} ${c.x} ${c.y} ${d.x} ${d.y}`)
    .join("");

function build(
  trunk: Cubic[],
  branches: Cubic[],
  rest: Omit<Geometry, "fork" | "routes" | "trunk">,
): Geometry {
  return {
    ...rest,
    trunk: draw(trunk),
    fork: sample(trunk).length,
    routes: branches.map((branch) => ({
      d: draw([...trunk, branch]),
      ...sample([...trunk, branch]),
    })),
  };
}

/** Position and unit direction at a distance along a route. */
export function at(route: Route, s: number) {
  const n = route.points.length - 1;
  const f = Math.min(1, Math.max(0, s / route.length)) * n;
  const i = Math.min(n - 1, Math.floor(f));
  const a = route.points[i];
  const b = route.points[i + 1];
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const tx = (b.x - a.x) / l;
  const ty = (b.y - a.y) / l;
  // Past either end the ball carries straight on.
  const over = s < 0 ? s : s > route.length ? s - route.length : 0;
  return {
    x: a.x + (b.x - a.x) * (f - i) + tx * over,
    y: a.y + (b.y - a.y) * (f - i) + ty * over,
    tx,
    ty,
  };
}

/** Closest point on a route to `q`. */
export function nearest(route: Route, q: Pt) {
  const { points } = route;
  const unit = route.length / (points.length - 1);
  let best = Infinity;
  let s = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const dx = points[i + 1].x - a.x;
    const dy = points[i + 1].y - a.y;
    const t = Math.min(
      1,
      Math.max(0, ((q.x - a.x) * dx + (q.y - a.y) * dy) / (dx * dx + dy * dy)),
    );
    const d = Math.hypot(q.x - a.x - dx * t, q.y - a.y - dy * t);
    if (d < best) {
      best = d;
      s = (i + t) * unit;
    }
  }
  return { s, distance: best };
}

export const WIDE = build(
  [[p(104, 440), p(350, 440), p(300, 322), p(560, 322)]],
  [
    [p(560, 322), p(700, 322), p(668, 100), p(816, 100)],
    [p(560, 322), p(664, 322), p(700, 246), p(816, 246)],
    [p(560, 322), p(664, 322), p(700, 392), p(816, 392)],
  ],
  {
    width: 1168,
    height: 540,
    ball: 32,
    hit: 44,
    track: 26,
    dock: 42,
    rest: 236,
    start: { label: p(104, 508), anchor: "middle" },
    stations: [
      { at: 150, label: p(194, 366), anchor: "middle" },
      { at: 356, label: p(420, 278), anchor: "middle" },
    ],
    ends: [100, 246, 392].map((y) => ({
      dock: p(816, y),
      glyph: p(912, y),
      label: p(966, y + 6),
      anchor: "start" as const,
      stacked: false,
    })),
  },
);

export const COMPACT = build(
  [
    [p(48, 470), p(150, 470), p(300, 486), p(300, 408)],
    [p(300, 408), p(300, 336), p(180, 372), p(180, 280)],
  ],
  [
    [p(180, 280), p(180, 214), p(62, 252), p(62, 168)],
    [p(180, 280), p(180, 240), p(180, 210), p(180, 168)],
    [p(180, 280), p(180, 214), p(298, 252), p(298, 168)],
  ],
  {
    width: 360,
    height: 540,
    ball: 25,
    hit: 34,
    track: 20,
    dock: 31,
    rest: 208,
    start: { label: p(20, 522), anchor: "start" },
    stations: [
      { at: 118, label: p(166, 444), anchor: "middle" },
      { at: 288, label: p(256, 404), anchor: "end" },
    ],
    ends: [62, 180, 298].map((x) => ({
      dock: p(x, 168),
      glyph: p(x, 48),
      label: p(x, 100),
      anchor: "middle" as const,
      stacked: true,
    })),
  },
);
