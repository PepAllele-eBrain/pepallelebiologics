import { useEffect, useRef, type KeyboardEvent } from "react";
import { sliderKey, svgPoint, svgScale, useDrag } from "../lib/drag";
import {
  SPRING,
  clamp,
  lerp,
  onFrame,
  prefersReducedMotion,
  project,
  softClamp,
  useSpring,
} from "../lib/spring";
import { COUNT, IN_HELIX, createSim, measure, step, type Sim } from "./dynamicsSim";
import { afterPress } from "./afterPress";
import type { FigureProps } from "./types";

/* Page geometry, in viewBox units. */
const SCALE = 10.4;
const CX = 175;
const CY = 180;
const TRACK = { x0: 332, x1: 446, y: 302 };
const PLOT = { x0: 326, x1: 452, y0: 74, y1: 182 };
const TOP_RMSD = 9;

/* The clock: fixed steps, whatever the display's refresh rate. */
const TICK = 1 / 120;
const STEPS = 3;
const SAMPLE_EVERY = 5;
const SAMPLES = 110;

/* The frame, in the simulation's own units. */
const WALLS = {
  x0: (27 - CX) / SCALE,
  x1: (452 - CX) / SCALE,
  y0: (CY - 331) / SCALE,
  y1: (CY - 29) / SCALE,
};

const SUB = 5;
const SLOTS = (COUNT - 1) * SUB;
const slots = Array.from({ length: SLOTS }, (_, i) => i);
const LAST = COUNT - 1;
const MAX_PULL = 10;

/* Outer faces are solid ink, inner faces recede. */
const SHADES = [
  "var(--mute)",
  "color-mix(in srgb, var(--mute) 60%, var(--ink-3))",
  "color-mix(in srgb, var(--ink) 80%, var(--ink-3))",
  "var(--ink)",
];

const heatAt = (t: number) => 0.12 + 21 * t ** 2;
const warmth = (t: number) =>
  t < 0.15 ? "cold" : t < 0.45 ? "cool" : t < 0.75 ? "warm" : "hot";

type View = {
  sx: Float64Array;
  sy: Float64Array;
  z: Float64Array;
  /** Half width of the ribbon on screen, and whether its outer face shows. */
  wx: Float64Array;
  wy: Float64Array;
  face: Float64Array;
  order: number[];
};

const createView = (): View => {
  const n = SLOTS + 1;
  return {
    sx: new Float64Array(n),
    sy: new Float64Array(n),
    z: new Float64Array(n),
    wx: new Float64Array(n),
    wy: new Float64Array(n),
    face: new Float64Array(n),
    order: slots.slice(),
  };
};

/** Turn bead positions into a ribbon: a spline with a width vector. */
function project3d({ p }: Sim, view: View) {
  const c = (i: number, k: number) => p[clamp(i, 0, LAST) * 3 + k];
  // Within a helix the binormal runs along its axis, which is where the
  // ribbon is wide.
  const bin = (i: number) => {
    const j = clamp(i, 1, LAST - 1);
    const ax = c(j, 0) - c(j - 1, 0);
    const ay = c(j, 1) - c(j - 1, 1);
    const az = c(j, 2) - c(j - 1, 2);
    const bx = c(j + 1, 0) - c(j, 0);
    const by = c(j + 1, 1) - c(j, 1);
    const bz = c(j + 1, 2) - c(j, 2);
    const x = ay * bz - az * by;
    const y = az * bx - ax * bz;
    const z = ax * by - ay * bx;
    const n = Math.hypot(x, y, z) || 1;
    return [x / n, y / n];
  };
  // Which way round the width vector points is arbitrary, so carry it along
  // the chain. Otherwise the ribbon pinches where neighbours disagree.
  let sign = 1;
  let lastX = 0;
  let lastY = 0;
  for (let i = 0; i < LAST; i++) {
    const b0 = bin(IN_HELIX[i] ? i : i + 1);
    const b1 = bin(IN_HELIX[i + 1] ? i + 1 : i);
    if (!IN_HELIX[i] && IN_HELIX[i + 1])
      sign = b1[0] * lastX + b1[1] * lastY < 0 ? -1 : 1;
    for (let s = 0; s < SUB || (i === LAST - 1 && s === SUB); s++) {
      const t = s / SUB;
      const n = i * SUB + s;
      const pos = [0, 0, 0];
      const vel = [0, 0, 0];
      const acc = [0, 0, 0];
      for (let k = 0; k < 3; k++) {
        const a = c(i - 1, k);
        const b = c(i, k);
        const d = c(i + 1, k);
        const e = c(i + 2, k);
        const m1 = (d - a) / 2;
        const m2 = (e - b) / 2;
        const c3 = 2 * (b - d) + m1 + m2;
        const c2 = 3 * (d - b) - 2 * m1 - m2;
        pos[k] = b + t * (m1 + t * (c2 + t * c3));
        vel[k] = m1 + t * (2 * c2 + 3 * t * c3);
        acc[k] = 2 * c2 + 6 * t * c3;
      }
      // How much this stretch is helix: ends taper into the loop.
      const h = lerp(IN_HELIX[i], IN_HELIX[i + 1], t);
      const speed = Math.hypot(vel[0], vel[1]) || 1;
      let px = -vel[1] / speed;
      let py = vel[0] / speed;
      const bx = sign * lerp(b0[0], b1[0], t);
      const by = sign * lerp(b0[1], b1[1], t);
      const turned = n === 0 ? px * bx + py * by : px * lastX + py * lastY;
      if (turned < 0) {
        px = -px;
        py = -py;
      }
      const ease = h * h * (3 - 2 * h);
      const wx = lerp(px * 0.5, bx * 1.62, ease);
      const wy = lerp(py * 0.5, by * 1.62, ease);
      lastX = wx;
      lastY = wy;
      view.sx[n] = CX + pos[0] * SCALE;
      view.sy[n] = CY - pos[1] * SCALE;
      view.z[n] = pos[2];
      view.wx[n] = wx * SCALE;
      view.wy[n] = -wy * SCALE;
      const an = Math.hypot(...acc) || 1;
      view.face[n] = ease > 0.4 ? -acc[2] / an : 0.3;
    }
  }
}

const f1 = (n: number) => n.toFixed(1);

export default function Dynamics({ active }: FigureProps) {
  const svg = useRef<SVGSVGElement>(null);
  const ribbon = useRef<SVGGElement>(null);
  const hit = useRef<SVGPathElement>(null);
  const terminus = useRef<SVGGElement>(null);
  const grip = useRef<SVGGElement>(null);
  const trace = useRef<SVGPathElement>(null);
  const live = useRef<SVGCircleElement>(null);
  const reading = useRef<SVGTextElement>(null);
  const knob = useRef<SVGGElement>(null);
  const filled = useRef<SVGLineElement>(null);
  const slider = useRef<SVGGElement>(null);

  const sim = useRef<Sim | null>(null);
  const view = useRef<View | null>(null);
  const history = useRef<number[]>([0]);
  const offset = useRef({ x: 0, y: 0 });
  const pullFrom = useRef({ x: 0, y: 0, dx: 0, dy: 0 });
  const grabbedAt = useRef(0);

  const draw = () => {
    const s = sim.current;
    const v = view.current;
    if (!s || !v || !ribbon.current) return;
    project3d(s, v);
    const { sx, sy, wx, wy, z, face, order } = v;
    order.sort((a, b) => z[a] + z[a + 1] - z[b] - z[b + 1]);
    const nodes = ribbon.current.children;
    for (let n = 0; n < SLOTS; n++) {
      const i = order[n];
      const j = i + 1;
      const a = `${f1(sx[i] + wx[i])} ${f1(sy[i] + wy[i])}`;
      const b = `${f1(sx[j] + wx[j])} ${f1(sy[j] + wy[j])}`;
      const c = `${f1(sx[j] - wx[j])} ${f1(sy[j] - wy[j])}`;
      const d = `${f1(sx[i] - wx[i])} ${f1(sy[i] - wy[i])}`;
      nodes[n * 2].setAttribute("d", `M${a}L${b}M${c}L${d}`);
      // The face runs a little way into its neighbours to cover the seams.
      const e = i > 0 ? i - 1 : i;
      const g = j < SLOTS ? j + 1 : j;
      const near = (from: number, to: number, side: number) => {
        const x0 = sx[from] + side * wx[from];
        const y0 = sy[from] + side * wy[from];
        const x1 = sx[to] + side * wx[to];
        const y1 = sy[to] + side * wy[to];
        return `${f1(x0 + (x1 - x0) * 0.4)} ${f1(y0 + (y1 - y0) * 0.4)}`;
      };
      const face2 = nodes[n * 2 + 1] as SVGPathElement;
      face2.setAttribute(
        "d",
        `M${near(i, e, 1)}L${a}L${b}L${near(j, g, 1)}L${near(j, g, -1)}L${c}L${d}L${near(i, e, -1)}Z`,
      );
      const out = (face[i] + face[j]) / 2;
      const shade = SHADES[out > 0.25 ? 3 : out > 0 ? 2 : out > -0.3 ? 1 : 0];
      if (face2.style.fill !== shade) {
        face2.style.fill = shade;
        face2.style.stroke = shade;
      }
    }
    let path = "";
    for (let i = 0; i < COUNT; i++)
      path += `${i ? "L" : "M"}${f1(sx[i * SUB])} ${f1(sy[i * SUB])}`;
    hit.current?.setAttribute("d", path);
    terminus.current?.setAttribute(
      "transform",
      `translate(${f1(sx[SLOTS])} ${f1(sy[SLOTS])})`,
    );
    const g = grip.current;
    if (g) {
      const bead = s.held?.bead;
      g.style.opacity = bead === undefined || bead === LAST ? "0" : "1";
      if (bead !== undefined)
        g.setAttribute(
          "transform",
          `translate(${f1(sx[bead * SUB])} ${f1(sy[bead * SUB])})`,
        );
    }
  };

  const sample = () => {
    const s = sim.current;
    if (!s) return;
    measure(s);
    const h = history.current;
    h.push(s.rmsd);
    if (h.length > SAMPLES) h.shift();
    const dx = (PLOT.x1 - PLOT.x0) / (SAMPLES - 1);
    const y = (r: number) =>
      lerp(PLOT.y1 - 3, PLOT.y0, Math.min(1.06, r / TOP_RMSD));
    const start = PLOT.x1 - (h.length - 1) * dx;
    trace.current?.setAttribute(
      "d",
      h.map((r, i) => `${i ? "L" : "M"}${f1(start + i * dx)} ${f1(y(r))}`).join(""),
    );
    live.current?.setAttribute("cy", f1(y(s.rmsd)));
    if (reading.current) reading.current.textContent = `${s.rmsd.toFixed(1)} Å`;
  };

  const describePull = () => {
    const el = terminus.current;
    const s = sim.current;
    if (!el || !s) return;
    el.setAttribute("aria-valuenow", String(Math.round(pull.target)));
    el.setAttribute(
      "aria-valuetext",
      pull.target > 0
        ? `End of the chain pulled out ${Math.round(pull.target)} angstroms`
        : "Released",
    );
  };

  /** Without an animation loop, let the structure respond in one go. */
  const settle = (steps: number, heat: number) => {
    const s = sim.current;
    if (!s) return;
    for (let n = 0; n < steps; n++) {
      step(s, heat, WALLS);
      if (n % 60 === 59) sample();
    }
    if (steps % 60) sample();
    draw();
  };

  const temperature = useSpring(0.22, (t) => {
    const x = lerp(TRACK.x0, TRACK.x1, t);
    knob.current?.setAttribute("transform", `translate(${x} ${TRACK.y})`);
    filled.current?.setAttribute("x2", String(clamp(x, TRACK.x0, TRACK.x1)));
    const el = slider.current;
    const at = clamp(temperature.target, 0, 1);
    el?.setAttribute("aria-valuenow", String(Math.round(at * 100)));
    el?.setAttribute("aria-valuetext", warmth(at));
  });
  const heatNow = () => heatAt(clamp(temperature.value, 0, 1));

  const pull = useSpring(0, (amount) => {
    const s = sim.current;
    if (!s?.held) return;
    const { x, y, dx, dy } = pullFrom.current;
    if (s.held.bead === LAST && (amount > 0.05 || pull.target > 0)) {
      s.held.x = clamp(x + dx * amount, WALLS.x0, WALLS.x1);
      s.held.y = clamp(y + dy * amount, WALLS.y0, WALLS.y1);
    }
    if (pull.target === 0 && amount < 0.3) s.held = null;
    if (prefersReducedMotion()) settle(600, heatNow());
  });

  useEffect(() => {
    sim.current ??= createSim();
    view.current ??= createView();
    draw();
  });

  useEffect(() => {
    if (!active) return;
    let owed = 0;
    let count = 0;
    return onFrame((dt) => {
      const s = sim.current;
      if (!s || prefersReducedMotion()) return;
      owed += dt;
      const heat = heatNow();
      while (owed >= TICK) {
        owed -= TICK;
        for (let n = 0; n < STEPS; n++) step(s, heat, WALLS);
        if (++count % SAMPLE_EVERY === 0) sample();
      }
      draw();
    });
    // Everything inside reads refs, so the loop only follows `active`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const release = () => {
    if (!sim.current?.held) return;
    sim.current.held = null;
    if (prefersReducedMotion()) settle(2400, heatNow());
    else draw();
  };

  const dragChain = useDrag({
    threshold: 2,
    onPress: ({ x, y }) => {
      const s = sim.current;
      const v = view.current;
      if (!s || !v || !svg.current) return;
      pull.stop();
      const at = svgPoint(svg.current, x, y);
      let bead = 0;
      let best = Infinity;
      for (let i = 0; i < COUNT; i++) {
        // Where turns overlap, prefer the one in front.
        const d =
          Math.hypot(v.sx[i * SUB] - at.x, v.sy[i * SUB] - at.y) - v.z[i * SUB] * 1.2;
        if (d < best) {
          best = d;
          bead = i;
        }
      }
      offset.current = {
        x: v.sx[bead * SUB] - at.x,
        y: v.sy[bead * SUB] - at.y,
      };
      s.held = { bead, x: s.p[bead * 3], y: s.p[bead * 3 + 1] };
      afterPress(release);
      draw();
    },
    onMove: ({ x, y }) => {
      const s = sim.current;
      if (!s?.held || !svg.current) return;
      const at = svgPoint(svg.current, x, y);
      s.held.x = (softClamp(at.x + offset.current.x, 24, 456, 120) - CX) / SCALE;
      s.held.y = (CY - softClamp(at.y + offset.current.y, 24, 336, 120)) / SCALE;
      if (prefersReducedMotion()) settle(12, heatNow());
    },
    onEnd: release,
    onTap: release,
  });

  const onPullKey = (event: KeyboardEvent) => {
    const s = sim.current;
    if (!s) return;
    const next =
      event.key === "Escape"
        ? 0
        : sliderKey(event.key, pull.target, { min: 0, max: MAX_PULL, step: 1 });
    if (next === null) return;
    event.preventDefault();
    if (next > 0 && !s.held) {
      const x = s.p[LAST * 3];
      const y = s.p[LAST * 3 + 1];
      // Up and slightly outward, clear of the plot.
      pullFrom.current = { x, y, dx: 0.12, dy: 0.99 };
      pull.set(0);
      s.held = { bead: LAST, x, y };
    }
    pull.to(next, { config: SPRING.move });
    describePull();
  };

  const setTemperature = (t: number, velocity = 0) => {
    temperature.to(t, {
      velocity,
      config: Math.abs(velocity) > 0.8 ? SPRING.flick : SPRING.ui,
    });
    if (prefersReducedMotion()) settle(900, heatAt(t));
  };

  const span = TRACK.x1 - TRACK.x0;
  const dragHeat = useDrag({
    axis: "x",
    threshold: 3,
    onPress: () => {
      temperature.stop();
      grabbedAt.current = temperature.value;
      afterPress(() => {
        if (!temperature.moving) temperature.to(temperature.target);
      });
    },
    onMove: ({ dx }) => {
      if (!svg.current) return;
      const t = grabbedAt.current + dx / svgScale(svg.current) / span;
      temperature.set(softClamp(t, 0, 1, 0.35));
    },
    onEnd: ({ vx }) => {
      if (!svg.current) return;
      const v = vx / svgScale(svg.current) / span;
      setTemperature(clamp(temperature.value + project(v, 0.99), 0, 1), v);
    },
    onTap: ({ x, y }) => {
      if (!svg.current) return;
      const at = svgPoint(svg.current, x, y);
      setTemperature(clamp((at.x - TRACK.x0) / span, 0, 1));
    },
  });

  const onHeatKey = (event: KeyboardEvent) => {
    const next = sliderKey(event.key, temperature.target, { min: 0, max: 1, step: 0.05 });
    if (next === null) return;
    event.preventDefault();
    setTemperature(next);
  };

  return (
    <svg ref={svg} className="figure" viewBox="0 0 480 360">
      <g aria-hidden="true">
        <text x={PLOT.x0} y={50} style={{ fontSize: 16 }}>
          RMSD
        </text>
        <text
          ref={reading}
          x={PLOT.x1}
          y={50}
          textAnchor="end"
          style={{
            fontSize: 16,
            fontWeight: 600,
            fill: "var(--ink)",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          0.0 Å
        </text>
        <path
          d={`M${PLOT.x0} ${PLOT.y0}V${PLOT.y1}H${PLOT.x1}`}
          fill="none"
          stroke="var(--mute)"
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          ref={trace}
          fill="none"
          stroke="var(--ink)"
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <circle ref={live} cx={PLOT.x1} cy={PLOT.y1 - 3} r={5} fill="var(--ink)" />
      </g>

      <g
        className="grab drag-both"
        {...dragChain}
        onMouseDown={(event) => event.preventDefault()}
      >
        <path
          ref={hit}
          fill="none"
          stroke="transparent"
          strokeWidth={60}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <g ref={ribbon} aria-hidden="true" pointerEvents="none">
          {slots.flatMap((i) => [
            <path key={`e${i}`} fill="none" stroke="var(--surface)" strokeWidth={5} />,
            <path key={`f${i}`} strokeWidth={1.2} strokeLinejoin="round" />,
          ])}
        </g>
        <g
          ref={terminus}
          role="slider"
          tabIndex={0}
          aria-label="Pull the end of the protein chain"
          aria-valuemin={0}
          aria-valuemax={MAX_PULL}
          aria-valuenow={0}
          aria-valuetext="Released"
          onKeyDown={onPullKey}
          onBlur={() => pull.target > 0 && pull.to(0, { config: SPRING.move })}
        >
          <circle r={11} fill="var(--ink)" stroke="var(--surface)" strokeWidth={4} />
          <circle r={4} fill="var(--surface)" />
        </g>
        <g ref={grip} aria-hidden="true" pointerEvents="none" style={{ opacity: 0 }}>
          <circle r={11} fill="var(--ink)" stroke="var(--surface)" strokeWidth={4} />
          <circle r={4} fill="var(--surface)" />
        </g>
      </g>

      <g
        ref={slider}
        className="grab drag-x"
        role="slider"
        tabIndex={0}
        aria-label="Temperature"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={22}
        aria-valuetext="cool"
        onKeyDown={onHeatKey}
        onMouseDown={(event) => event.preventDefault()}
        {...dragHeat}
      >
        <rect x={312} y={262} width={154} height={74} fill="transparent" />
        <text x={TRACK.x0 - 6} y={274} style={{ fontSize: 16 }}>
          Temperature
        </text>
        <line
          x1={TRACK.x0}
          x2={TRACK.x1}
          y1={TRACK.y}
          y2={TRACK.y}
          stroke="var(--mute)"
          strokeWidth={6}
          strokeLinecap="round"
        />
        <line
          ref={filled}
          x1={TRACK.x0}
          x2={TRACK.x0}
          y1={TRACK.y}
          y2={TRACK.y}
          stroke="var(--ink)"
          strokeWidth={6}
          strokeLinecap="round"
        />
        <g ref={knob}>
          <circle r={13} fill="var(--ink)" stroke="var(--surface)" strokeWidth={4} />
        </g>
      </g>
    </svg>
  );
}
