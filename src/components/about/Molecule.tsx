import { useEffect, useRef, type KeyboardEvent } from "react";
import { svgPoint, useDrag } from "../../lib/drag";
import { onFrame, prefersReducedMotion } from "../../lib/spring";
import { LOGO_LINKS, LOGO_NODES } from "../../lib/logo";

export type Allele = "a" | "b";
const BRANCH = 7;
/* The branch sits on the left in the logo. The other allele puts it right. */
const BRANCH_HOME: Record<Allele, readonly [number, number]> = {
  a: [171, 548],
  b: [357, 598],
};
const IDLE = 0.02;

type Props = {
  active: boolean;
  allele: Allele;
  /** Which part the text is talking about. */
  part: "chain" | "branch" | null;
  onSwap: () => void;
};

/** The company's own mark, as something you can take hold of. */
export default function Molecule({ active, allele, part, onSwap }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const circles = useRef<(SVGGElement | null)[]>([]);
  const lines = useRef<(SVGLineElement | null)[]>([]);
  const sim = useRef(
    LOGO_NODES.map(([x, y], i) => {
      const [hx, hy] = i === BRANCH ? BRANCH_HOME[allele] : [x, y];
      return { x: hx, y: hy, vx: 0, vy: 0, hx, hy };
    }),
  );
  const held = useRef<{ i: number; x: number; y: number; ox: number; oy: number } | null>(null);
  const run = useRef<() => void>(() => {});

  useEffect(() => {
    const paint = () => {
      const nodes = sim.current;
      nodes.forEach((n, i) =>
        circles.current[i]?.setAttribute("transform", `translate(${n.x.toFixed(2)} ${n.y.toFixed(2)})`),
      );
      LOGO_LINKS.forEach(([a, b], i) => {
        const line = lines.current[i];
        line?.setAttribute("x1", nodes[a].x.toFixed(2));
        line?.setAttribute("y1", nodes[a].y.toFixed(2));
        line?.setAttribute("x2", nodes[b].x.toFixed(2));
        line?.setAttribute("y2", nodes[b].y.toFixed(2));
      });
    };
    let off: (() => void) | null = null;
    const step = (dt: number) => {
      const nodes = sim.current;
      const sub = 6;
      const h = dt / sub;
      for (let k = 0; k < sub; k++) {
        const force = nodes.map((n) => ({
          x: (n.hx - n.x) * 26 - n.vx * 6.5,
          y: (n.hy - n.y) * 26 - n.vy * 6.5,
        }));
        for (const [a, b] of LOGO_LINKS) {
          const A = nodes[a];
          const B = nodes[b];
          // Each bond wants its original offset, so a pull travels down the chain.
          const ex = B.x - A.x - (B.hx - A.hx);
          const ey = B.y - A.y - (B.hy - A.hy);
          const ax = ex * 210 + (B.vx - A.vx) * 5;
          const ay = ey * 210 + (B.vy - A.vy) * 5;
          force[a].x += ax;
          force[a].y += ay;
          force[b].x -= ax;
          force[b].y -= ay;
        }
        nodes.forEach((n, i) => {
          if (held.current?.i === i) {
            const nx = held.current.x;
            const ny = held.current.y;
            n.vx = (nx - n.x) / Math.max(dt, 0.008);
            n.vy = (ny - n.y) / Math.max(dt, 0.008);
            n.x = nx;
            n.y = ny;
            return;
          }
          n.vx += force[i].x * h;
          n.vy += force[i].y * h;
          n.x += n.vx * h;
          n.y += n.vy * h;
        });
      }
    };
    const tick = (dt: number) => {
      step(dt);
      paint();
      const still = sim.current.every(
        (n) =>
          Math.abs(n.vx) + Math.abs(n.vy) < 0.6 &&
          Math.abs(n.x - n.hx) + Math.abs(n.y - n.hy) < IDLE * 20,
      );
      if (still && !held.current) {
        off?.();
        off = null;
      }
    };
    run.current = () => {
      if (prefersReducedMotion()) {
        // No oscillation: place everything where it would come to rest.
        for (let i = 0; i < 240; i++) step(1 / 60);
        paint();
        return;
      }
      off ??= onFrame(tick);
    };
    paint();
    if (active) run.current();
    return () => {
      off?.();
      off = null;
    };
  }, [active]);

  useEffect(() => {
    const branch = sim.current[BRANCH];
    const [hx, hy] = BRANCH_HOME[allele];
    if (branch.hx === hx) return;
    branch.hx = hx;
    branch.hy = hy;
    run.current();
  }, [allele]);

  const drag = useDrag({
    axis: "both",
    threshold: 3,
    onPress: ({ x, y }) => {
      const p = svgPoint(svg.current!, x, y);
      let i = 0;
      let best = Infinity;
      sim.current.forEach((n, k) => {
        const d = Math.hypot(n.x - p.x, n.y - p.y) - LOGO_NODES[k][2];
        if (d < best) {
          best = d;
          i = k;
        }
      });
      const n = sim.current[i];
      held.current = { i, x: n.x, y: n.y, ox: n.x - p.x, oy: n.y - p.y };
      run.current();
    },
    onMove: ({ x, y }) => {
      const p = svgPoint(svg.current!, x, y);
      if (!held.current) return;
      held.current.x = p.x + held.current.ox;
      held.current.y = p.y + held.current.oy;
      if (prefersReducedMotion()) run.current();
    },
    onEnd: () => {
      held.current = null;
      run.current();
    },
    onCancel: () => {
      held.current = null;
      run.current();
    },
    onTap: () => {
      const tapped = held.current?.i;
      held.current = null;
      run.current();
      if (tapped === BRANCH) onSwap();
    },
  });

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    onSwap();
  };

  const dim = (i: number) =>
    part === "chain" ? i === BRANCH : part === "branch" ? i !== BRANCH : false;

  return (
    <svg ref={svg} viewBox="96 196 334 612" className="figure drag-both overflow-visible">
      {LOGO_LINKS.map(([a, b], i) => (
        <line
          key={i}
          ref={(el) => {
            lines.current[i] = el;
          }}
          strokeWidth="18"
          className="transition-[stroke] duration-200"
          stroke={dim(a) || dim(b) ? "var(--mute)" : "var(--ink)"}
        />
      ))}
      <g {...drag} className="grab">
        {LOGO_NODES.map(([, , r], i) => (
          <g
            key={i}
            ref={(el) => {
              circles.current[i] = el;
            }}
            {...(i === BRANCH
              ? {
                  role: "button",
                  tabIndex: 0,
                  "aria-label": "Swap the branch to its other allele",
                  "aria-pressed": allele === "b",
                  onKeyDown,
                }
              : { "aria-hidden": true })}
          >
            <circle r={r + 16} fill="transparent" />
            <circle
              r={r}
              className="transition-[fill] duration-200"
              fill={dim(i) ? "var(--mute)" : "var(--ink)"}
            />
          </g>
        ))}
      </g>
    </svg>
  );
}
