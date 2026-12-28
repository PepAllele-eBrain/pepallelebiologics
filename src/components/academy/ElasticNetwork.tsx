import { useEffect, useRef, type KeyboardEvent } from "react";
import { svgPoint, svgScale, useDrag } from "../../lib/drag";
import { focusQuietly, holdPage, onLetGo } from "./grab";
import { clamp, onFrame, prefersReducedMotion, rubberband } from "../../lib/spring";
import type { FigureProps } from "../../figures/types";

const SIZE = 480;
const EDGE = 12;

/* The educator comes first, then the learners around it. */
const HOMES = [
  { x: 240, y: 244, r: 54 },
  { x: 222, y: 70, r: 36 },
  { x: 394, y: 126, r: 36 },
  { x: 414, y: 300, r: 36 },
  { x: 298, y: 416, r: 36 },
  { x: 108, y: 392, r: 36 },
  { x: 70, y: 194, r: 36 },
];
const LINKS = HOMES.slice(1).map((home, i) => ({
  to: i + 1,
  rest: Math.hypot(home.x - HOMES[0].x, home.y - HOMES[0].y),
}));

/* Stiffness and damping, per unit of mass, in seconds. */
const PULL = 95;
const LINK_DRAG = 3.2;
const HOME = [46, 16];
const AIR = 2.3;
const MASS = [2.6, 1];
const STRING = 1500;
const STRING_DRAG = 9;
const TICK = 1 / 240;

type Body = { x: number; y: number; vx: number; vy: number; size: number };

type Network = {
  hold: (i: number, x: number, y: number) => void;
  drag: (x: number, y: number) => void;
  press: (i: number) => void;
  lift: () => void;
  release: (vx: number, vy: number) => void;
  push: (i: number, vx: number, vy: number) => void;
  rest: () => void;
  setActive: (active: boolean) => void;
  dispose: () => void;
};

function createNetwork(svg: SVGSVGElement): Network {
  // The educator is drawn last, on top, so look each disc up by index.
  const discs = HOMES.map(
    (_, i) => svg.querySelector<SVGGElement>(`[data-node="${i}"]`)!,
  );
  const lines = [...svg.querySelectorAll<SVGPathElement>("[data-link]")];
  const bodies: Body[] = HOMES.map(({ x, y }) => ({ x, y, vx: 0, vy: 0, size: 1 }));
  /* Each link carries a small mass at its middle, so it bows and hums. */
  const middles: Body[] = LINKS.map(({ to }) => ({
    x: (HOMES[0].x + HOMES[to].x) / 2,
    y: (HOMES[0].y + HOMES[to].y) / 2,
    vx: 0,
    vy: 0,
    size: 1,
  }));
  let held = -1;
  let pressed = -1;
  let offset = { x: 0, y: 0 };
  let off: (() => void) | null = null;
  let active = true;
  let awake = false;
  let spare = 0;
  /* Seconds since anything was thrown. See `firm` below. */
  let free = 0;

  const render = () => {
    bodies.forEach((b, i) => {
      discs[i].setAttribute(
        "transform",
        `translate(${b.x.toFixed(2)} ${b.y.toFixed(2)}) scale(${b.size.toFixed(4)})`,
      );
    });
    LINKS.forEach(({ to, rest }, i) => {
      const a = bodies[0];
      const b = bodies[to];
      const m = middles[i];
      // Control point that makes the curve pass through the middle mass.
      const cx = 2 * m.x - (a.x + b.x) / 2;
      const cy = 2 * m.y - (a.y + b.y) / 2;
      lines[i].setAttribute(
        "d",
        `M${a.x.toFixed(1)} ${a.y.toFixed(1)}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`,
      );
      // Stretching thins the link, slack thickens it.
      const l = Math.hypot(b.x - a.x, b.y - a.y);
      lines[i].setAttribute(
        "stroke-width",
        clamp(5 * (rest / Math.max(l, 1)) ** 1.3, 2, 9).toFixed(2),
      );
    });
  };

  const advance = (dt: number, air: number) => {
    const force = bodies.map((b, i) => {
      const k = HOME[i ? 1 : 0];
      return { x: (HOMES[i].x - b.x) * k, y: (HOMES[i].y - b.y) * k };
    });
    const hub = bodies[0];
    LINKS.forEach(({ to, rest }) => {
      const b = bodies[to];
      const dx = b.x - hub.x;
      const dy = b.y - hub.y;
      const l = Math.hypot(dx, dy) || 1;
      const ux = dx / l;
      const uy = dy / l;
      const along = (b.vx - hub.vx) * ux + (b.vy - hub.vy) * uy;
      const f = (l - rest) * PULL + along * LINK_DRAG;
      force[to].x -= ux * f;
      force[to].y -= uy * f;
      force[0].x += ux * f;
      force[0].y += uy * f;
    });
    // Discs push each other apart instead of overlapping. Shortly after a throw
    // that fades, so two that swapped places can pass on the way home.
    free = held < 0 && pressed < 0 ? free + dt : 0;
    const firm = clamp(1.6 - free, 0, 1);
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const dx = bodies[j].x - bodies[i].x;
        const dy = bodies[j].y - bodies[i].y;
        const l = Math.hypot(dx, dy) || 1;
        const gap = l - HOMES[i].r - HOMES[j].r - 6;
        if (gap >= 0) continue;
        const f = (gap * 1100 * firm) / l;
        force[i].x += dx * f;
        force[i].y += dy * f;
        force[j].x -= dx * f;
        force[j].y -= dy * f;
      }
    }
    const drag = Math.exp(-air * dt);
    bodies.forEach((b, i) => {
      if (i === held) return;
      const mass = MASS[i ? 1 : 0];
      b.vx = (b.vx + (force[i].x / mass) * dt) * drag;
      b.vy = (b.vy + (force[i].y / mass) * dt) * drag;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      const min = HOMES[i].r + EDGE;
      const max = SIZE - min;
      if (b.x < min || b.x > max) {
        b.x = clamp(b.x, min, max);
        b.vx *= -0.45;
      }
      if (b.y < min || b.y > max) {
        b.y = clamp(b.y, min, max);
        b.vy *= -0.45;
      }
    });
    const hum = Math.exp(-STRING_DRAG * dt);
    middles.forEach((m, i) => {
      const b = bodies[LINKS[i].to];
      m.vx = (m.vx + ((hub.x + b.x) / 2 - m.x) * STRING * dt) * hum;
      m.vy = (m.vy + ((hub.y + b.y) / 2 - m.y) * STRING * dt) * hum;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
    });
  };

  const settle = () => {
    bodies.forEach((b, i) => {
      Object.assign(b, { x: HOMES[i].x, y: HOMES[i].y, vx: 0, vy: 0, size: 1 });
    });
    middles.forEach((m, i) => {
      const b = HOMES[LINKS[i].to];
      Object.assign(m, { x: (HOMES[0].x + b.x) / 2, y: (HOMES[0].y + b.y) / 2, vx: 0, vy: 0 });
    });
    render();
  };

  const sleep = () => {
    off?.();
    off = null;
  };

  const frame = (dt: number) => {
    spare += dt;
    while (spare >= TICK) {
      advance(TICK, AIR);
      spare -= TICK;
    }
    let energy = 0;
    bodies.forEach((b, i) => {
      const size = i === pressed ? 1.07 : 1;
      b.size += (size - b.size) * (1 - Math.exp(-dt * 26));
      energy = Math.max(
        energy,
        Math.hypot(b.vx, b.vy) / 8,
        Math.hypot(b.x - HOMES[i].x, b.y - HOMES[i].y),
        Math.abs(b.size - size) * 60,
      );
    });
    middles.forEach((m) => {
      energy = Math.max(energy, Math.hypot(m.vx, m.vy) / 20);
    });
    if (energy < 0.2 && held < 0 && pressed < 0) {
      awake = false;
      sleep();
      settle();
      return;
    }
    render();
  };

  const wake = () => {
    if (prefersReducedMotion()) return;
    awake = true;
    if (active && !off) {
      spare = 0;
      off = onFrame(frame);
    }
  };

  /* With reduced motion the network is posed, not animated. */
  const pose = () => {
    for (let i = 0; i < 420; i++) advance(TICK, 16);
    render();
  };

  const moveHeld = (x: number, y: number) => {
    const b = bodies[held];
    const min = HOMES[held].r + EDGE;
    const max = SIZE - min;
    const soft = (v: number) =>
      v < min
        ? min + rubberband(v - min, 24)
        : v > max
          ? max + rubberband(v - max, 24)
          : v;
    b.x = soft(x);
    b.y = soft(y);
    b.vx = 0;
    b.vy = 0;
    if (prefersReducedMotion()) pose();
    else wake();
  };

  settle();
  return {
    press(i) {
      pressed = i;
      // Caught: it stops under the finger while the rest carries on.
      held = i;
      bodies[i].vx = 0;
      bodies[i].vy = 0;
      wake();
    },
    hold(i, x, y) {
      held = i;
      const p = svgPoint(svg, x, y);
      offset = { x: p.x - bodies[i].x, y: p.y - bodies[i].y };
    },
    drag(x, y) {
      if (held < 0) return;
      const p = svgPoint(svg, x, y);
      moveHeld(p.x - offset.x, p.y - offset.y);
    },
    lift() {
      pressed = -1;
      held = -1;
      if (prefersReducedMotion()) settle();
      else wake();
    },
    release(vx, vy) {
      const i = held < 0 ? pressed : held;
      if (i < 0 || prefersReducedMotion()) return;
      const scale = svgScale(svg);
      const speed = Math.hypot(vx, vy) / scale;
      const limit = Math.min(1, 2600 / Math.max(speed, 1));
      bodies[i].vx = (vx / scale) * limit;
      bodies[i].vy = (vy / scale) * limit;
      wake();
    },
    push(i, vx, vy) {
      if (prefersReducedMotion()) {
        held = i;
        moveHeld(HOMES[i].x + vx * 0.06, HOMES[i].y + vy * 0.06);
        held = -1;
        return;
      }
      bodies[i].vx += vx;
      bodies[i].vy += vy;
      free = 0;
      wake();
    },
    rest: () => {
      if (prefersReducedMotion()) settle();
    },
    setActive(next) {
      active = next;
      if (!active) sleep();
      else if (awake) wake();
    },
    dispose: sleep,
  };
}

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

function Node({
  index,
  network,
}: {
  index: number;
  network: { current: Network | null };
}) {
  const { x, y, r } = HOMES[index];
  const educator = index === 0;
  const drag = useDrag({
    axis: "both",
    threshold: 2,
    onPress: () => {
      network.current?.press(index);
      onLetGo(() => network.current?.lift());
    },
    onStart: (info) => network.current?.hold(index, info.x, info.y),
    onMove: (info) => network.current?.drag(info.x, info.y),
    onEnd: ({ vx, vy }) => network.current?.release(vx, vy),
  });
  const onKeyDown = (event: KeyboardEvent) => {
    const arrow =
      ARROWS[event.key] ??
      (event.key === "Enter" || event.key === " " ? ARROWS.ArrowUp : null);
    if (!arrow) return;
    event.preventDefault();
    const push = educator ? 1100 : 800;
    network.current?.push(index, arrow[0] * push, arrow[1] * push);
  };
  return (
    <g
      {...drag}
      onMouseDown={focusQuietly}
      data-node={index}
      transform={`translate(${x} ${y})`}
      className="group grab drag-both"
      style={{ outline: "none" }}
      role="button"
      tabIndex={0}
      aria-label={
        educator
          ? "Educator, linked to every learner. Push with the arrow keys."
          : `Learner ${index}. Push with the arrow keys.`
      }
      onKeyDown={onKeyDown}
      onKeyUp={() => network.current?.rest()}
      onBlur={() => network.current?.rest()}
    >
      <circle
        r={r + 7}
        fill="var(--surface)"
        stroke="var(--ink)"
        strokeWidth="2"
        className="opacity-0 group-focus-visible:opacity-100"
      />
      <circle
        r={educator ? r : r - 1.25}
        fill={educator ? "var(--fill)" : "var(--raised)"}
        stroke={educator ? "none" : "var(--ink)"}
        strokeWidth="2.5"
      />
      <text
        y="5"
        textAnchor="middle"
        aria-hidden="true"
        style={{
          fontSize: educator ? 18 : 15,
          fontWeight: educator ? 600 : 500,
          letterSpacing: "-0.01em",
          fill: educator ? "var(--on-fill)" : "var(--ink)",
        }}
      >
        {educator ? "Educator" : "Learner"}
      </text>
    </g>
  );
}

/** An educator tied to six learners. Pull or throw anyone and the rest respond. */
export default function ElasticNetwork({ active }: FigureProps) {
  const svg = useRef<SVGSVGElement>(null);
  const network = useRef<Network | null>(null);

  useEffect(() => {
    const made = createNetwork(svg.current!);
    network.current = made;
    const holds = [...svg.current!.querySelectorAll("[data-node]")].map(holdPage);
    return () => {
      made.dispose();
      for (const letGo of holds) letGo();
    };
  }, []);
  useEffect(() => {
    network.current?.setActive(active);
  }, [active]);

  return (
    <svg
      ref={svg}
      className="figure"
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      role="group"
      aria-label="An educator connected to six learners by elastic links"
      fill="none"
      strokeLinecap="round"
    >
      <g aria-hidden="true" stroke="var(--ink)" strokeWidth="5">
        {LINKS.map(({ to }) => (
          <path
            key={to}
            data-link={to}
            d={`M${HOMES[0].x} ${HOMES[0].y}L${HOMES[to].x} ${HOMES[to].y}`}
          />
        ))}
      </g>
      {HOMES.map((_, i) => HOMES.length - 1 - i).map((i) => (
        <Node key={i} index={i} network={network} />
      ))}
    </svg>
  );
}
