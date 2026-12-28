import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { sliderKey, svgPoint, svgScale, useDrag } from "../../lib/drag";
import { useMediaQuery } from "../../lib/hooks";
import {
  SPRING,
  Spring,
  onFrame,
  prefersReducedMotion,
  rubberband,
} from "../../lib/spring";
import { focusQuietly, holdPage, onLetGo } from "./grab";
import { COMPACT, WIDE, at, nearest, type Geometry, type Pt } from "./pathData";

const STATIONS = ["Biotechnology", "Bioinformatics"];
const AREAS = [
  ["Protein", "design"],
  ["Molecular", "biology"],
  ["Computational", "tools"],
];
/** Friction of the coasting ball, per second. */
const FRICTION = 2.6;

type Vec = [number, number, number];

/** Turn a point on the ball as it rolls by `angle` towards (dx, dy). */
function roll([x, y, z]: Vec, dx: number, dy: number, angle: number): Vec {
  const along = x * dx + y * dy;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const move = along * c + z * s - along;
  return [x + dx * move, y + dy * move, z * c - along * s];
}

/** The part of the ball's engraved seam that faces the viewer. */
function seam(e1: Vec, e2: Vec, r: number) {
  let d = "";
  let open = false;
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    if (e1[2] * c + e2[2] * s < 0) {
      open = false;
      continue;
    }
    const x = (e1[0] * c + e2[0] * s) * r;
    const y = (e1[1] * c + e2[1] * s) * r;
    d += `${open ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`;
    open = true;
  }
  return d || "M0 0";
}

type Progress = { passed: number; branch: number | null; arrived: boolean };

type Motion = {
  branch: number;
  s: number;
  press: () => void;
  grab: (x: number, y: number) => void;
  drag: (x: number, y: number) => void;
  release: (vx: number, vy: number) => void;
  travel: (branch: number, s: number) => void;
  /** Where the ball is heading, so repeated key presses add up. */
  heading: () => number;
  dispose: () => void;
};

type Parts = {
  svg: SVGSVGElement;
  ball: SVGGElement;
  seam: SVGPathElement;
  travelled: SVGPathElement;
};

function createMotion(
  geo: Geometry,
  el: Parts,
  onProgress: (next: Progress) => void,
): Motion {
  const { routes, fork } = geo;
  let e1: Vec = [0.35, -0.301, 0.887];
  let e2: Vec = [0.936, 0.151, -0.318];
  let e3: Vec = [-0.038, 0.942, 0.334];
  let offset: Pt = { x: 0, y: 0 };
  let pointer: Pt = { x: 0, y: 0 };
  let goal = { branch: 1, s: geo.rest };
  let from = 1;
  let stopCoast: (() => void) | null = null;
  let dragging = false;
  let reported = "";

  const place = (branch: number, s: number) => {
    const ds = s - m.s;
    m.branch = branch;
    m.s = s;
    const route = routes[branch];
    const pos = at(route, s);
    const angle = ds / geo.ball;
    if (angle) {
      e1 = roll(e1, pos.tx, pos.ty, angle);
      e2 = roll(e2, pos.tx, pos.ty, angle);
      e3 = roll(e3, pos.tx, pos.ty, angle);
    }
    el.ball.setAttribute(
      "transform",
      `translate(${pos.x.toFixed(2)} ${pos.y.toFixed(2)})`,
    );
    // Two seams that cross, like the panels of a ball.
    const r = geo.ball - 5;
    el.seam.setAttribute("d", seam(e1, e2, r) + seam(e1, e3, r));
    el.travelled.setAttribute("d", route.d);
    el.travelled.setAttribute(
      "stroke-dasharray",
      `${Math.max(0.01, Math.min(s, route.length)).toFixed(2)} 9999`,
    );

    const passed = geo.stations.filter((station) => s >= station.at).length;
    const past = s > fork + geo.track ? branch : null;
    const arrived = s > route.length - 10;
    const area = AREAS[branch].join(" ");
    el.ball.setAttribute(
      "aria-valuenow",
      String(Math.round(Math.min(1, Math.max(0, s / route.length)) * 100)),
    );
    el.ball.setAttribute(
      "aria-valuetext",
      arrived
        ? area
        : past !== null
          ? `On the way to ${area}`
          : passed
            ? `Foundation, ${STATIONS[passed - 1]}`
            : "Foundation",
    );
    const key = `${passed}${past}${arrived}`;
    if (key !== reported) {
      reported = key;
      onProgress({ passed, branch: past, arrived });
    }
  };

  /* The ball sits `lag` behind its goal, measured along the network. The lag
     is zero while tracking the hand, and springs away when a route changes. */
  const show = (lag: number) => {
    const inBranch = goal.s - fork;
    if (from !== goal.branch && lag > inBranch) {
      place(from, fork + lag - inBranch);
    } else {
      place(goal.branch, goal.s - lag);
    }
  };
  const lag = new Spring(0, show);

  const aim = (branch: number, s: number) => {
    from = branch;
    if (m.branch === branch || m.s <= fork || s <= fork) {
      const keep = s <= fork ? m.branch : branch;
      goal = { branch: keep, s };
      from = keep;
      return s - m.s;
    }
    from = m.branch;
    goal = { branch, s };
    return s - fork + (m.s - fork);
  };

  const halt = () => {
    stopCoast?.();
    stopCoast = null;
    lag.stop();
    lag.value = 0;
    lag.velocity = 0;
    lag.target = 0;
    goal = { branch: m.branch, s: m.s };
    from = m.branch;
  };

  const settle = (branch: number, s: number, velocity: number, thrown: boolean) => {
    const distance = aim(branch, s);
    lag.value = distance;
    lag.to(0, { velocity: -velocity, config: thrown ? SPRING.flick : SPRING.move });
  };

  const coast = (velocity: number) => {
    let v = velocity;
    stopCoast = onFrame((dt) => {
      const end = routes[m.branch].length;
      const next = m.s + v * dt;
      v *= Math.exp(-FRICTION * dt);
      if (next > end || next < 0) {
        halt();
        settle(m.branch, next < 0 ? 0 : end, v, true);
      } else if (Math.abs(v) < 6) {
        halt();
      } else {
        place(m.branch, next);
      }
    });
  };

  const m: Motion = {
    branch: 1,
    s: geo.rest,
    press: halt,
    grab(x, y) {
      halt();
      dragging = true;
      pointer = svgPoint(el.svg, x, y);
      const pos = at(routes[m.branch], m.s);
      offset = { x: pointer.x - pos.x, y: pointer.y - pos.y };
    },
    drag(x, y) {
      if (!dragging) return;
      const next = svgPoint(el.svg, x, y);
      const step = Math.hypot(next.x - pointer.x, next.y - pointer.y);
      pointer = next;
      const q = { x: next.x - offset.x, y: next.y - offset.y };
      let branch = goal.branch;
      let hit = nearest(routes[branch], q);
      routes.forEach((route, i) => {
        if (i === goal.branch) return;
        const other = nearest(route, q);
        if (other.s > fork && other.distance < hit.distance - 2) {
          hit = other;
          branch = i;
        }
      });
      // Past either end the track gives a little, then resists.
      let s = hit.s;
      const { length } = routes[branch];
      if (s >= length - 0.01 || s <= 0.01) {
        const end = at(routes[branch], s);
        const over = (q.x - end.x) * end.tx + (q.y - end.y) * end.ty;
        if ((s > 1 && over > 0) || (s < 1 && over < 0)) s += rubberband(over, 70, 0.4);
      }
      const jumped =
        (branch !== goal.branch && (goal.s > fork + 24 || s > fork + 24 + step * 1.5)) ||
        Math.abs(s - goal.s) > step * 2 + 40;
      if (jumped && !prefersReducedMotion()) {
        lag.value = aim(branch, s);
        lag.to(0, { config: { damping: 1, response: 0.36 } });
        show(lag.value);
        return;
      }
      if (!lag.moving) from = s > fork ? branch : m.branch;
      goal = { branch: s > fork ? branch : goal.branch, s };
      show(lag.moving ? lag.value : 0);
    },
    release(vx, vy) {
      dragging = false;
      const end = routes[m.branch].length;
      if (m.s > end || m.s < 0) {
        const edge = m.s < 0 ? 0 : end;
        halt();
        settle(m.branch, edge, 0, false);
        return;
      }
      if (lag.moving || prefersReducedMotion()) return;
      const scale = svgScale(el.svg);
      const pos = at(routes[m.branch], m.s);
      const velocity = (vx * pos.tx + vy * pos.ty) / scale;
      if (Math.abs(velocity) < 40) return;
      // A throw towards the fork takes the branch it points at.
      if (m.s < fork && velocity > 0) {
        let best = -Infinity;
        const speed = Math.hypot(vx, vy);
        routes.forEach((route, i) => {
          const a = at(route, fork);
          const b = at(route, fork + (route.length - fork) * 0.7);
          const l = Math.hypot(b.x - a.x, b.y - a.y);
          const match = ((b.x - a.x) * vx + (b.y - a.y) * vy) / (l * speed);
          if (match > best) {
            best = match;
            m.branch = i;
          }
        });
      }
      halt();
      coast(velocity);
    },
    travel(branch, s) {
      stopCoast?.();
      stopCoast = null;
      const velocity = lag.moving ? lag.velocity : 0;
      const distance = aim(branch, s);
      lag.value = distance;
      if (prefersReducedMotion()) {
        halt();
        place(branch, s);
        return;
      }
      lag.to(0, { velocity, config: { damping: 1, response: 0.7 } });
    },
    heading: () => (lag.moving ? goal.s : m.s),
    dispose: halt,
  };

  place(1, geo.rest);
  return m;
}

/** Small engraved picture for each advanced area, drawn in a 64 unit square. */
function Glyph({ area }: { area: number }) {
  if (area === 0) {
    // An alpha helix on its side. Each half turn is a flat band seen in
    // perspective: the front falls to the right, the far side climbs back.
    const half = (x: number, dir: number) => {
      const edge = (shift: number) =>
        Array.from({ length: 13 }, (_, i) => {
          const t = i / 12;
          return `${(x + t * 9 + shift).toFixed(1)} ${(-dir * 25 * Math.cos(Math.PI * t)).toFixed(1)}`;
        });
      return `M${edge(-5).join("L")}L${edge(5).reverse().join("L")}Z`;
    };
    const turns = [-31, -13, 5, 23];
    return (
      <g fill="currentColor" stroke="none">
        {turns.slice(0, 3).map((x) => (
          <path key={x} d={half(x + 9, -1)} opacity="0.45" />
        ))}
        {turns.map((x) => (
          <path key={x} d={half(x, 1)} />
        ))}
      </g>
    );
  }
  if (area === 1) {
    // Right-handed double helix, upright: the front strand climbs to the right.
    const w = (y: number) => Math.sin((y / 60) * Math.PI * 2) * 17;
    const strand = (sign: number, a: number, b: number) => {
      let d = "";
      for (let y = a; y <= b; y += 2) d += `${y === a ? "M" : "L"}${(sign * w(y)).toFixed(1)} ${y}`;
      return d;
    };
    return (
      <>
        {[-22, -15, -8, 8, 15, 22].map((y) => (
          <path key={y} d={`M${-w(y)} ${y}H${w(y)}`} strokeWidth="2.5" />
        ))}
        <path d={strand(1, -32, 32)} strokeWidth="5" />
        <path d={strand(-1, -8, 8)} strokeWidth="13" stroke="var(--surface)" strokeLinecap="butt" />
        <path d={strand(-1, -32, 32)} strokeWidth="5" />
      </>
    );
  }
  // Aligned sequences, with the matching columns solid.
  const rows = ["101101", "111001", "101111"];
  return (
    <>
      {rows.flatMap((row, r) =>
        [...row].map((cell, c) => (
          <rect
            key={`${r}${c}`}
            x={-33 + c * 11.4}
            y={-25 + r * 18}
            width="8.6"
            height="14"
            rx="2"
            strokeWidth="1.5"
            fill={cell === "1" ? "currentColor" : "none"}
          />
        )),
      )}
    </>
  );
}

function Scene({ geo }: { geo: Geometry }) {
  const svg = useRef<SVGSVGElement>(null);
  const ball = useRef<SVGGElement>(null);
  const body = useRef<SVGGElement>(null);
  const seamRef = useRef<SVGPathElement>(null);
  const travelled = useRef<SVGPathElement>(null);
  const motion = useRef<Motion | null>(null);
  const size = useRef<Spring | null>(null);
  const [progress, setProgress] = useState<Progress>({
    passed: 1,
    branch: null,
    arrived: false,
  });

  useEffect(() => {
    const m = createMotion(
      geo,
      {
        svg: svg.current!,
        ball: ball.current!,
        seam: seamRef.current!,
        travelled: travelled.current!,
      },
      setProgress,
    );
    const scale = new Spring(1, (v) =>
      body.current?.setAttribute("transform", `scale(${v.toFixed(4)})`),
    );
    motion.current = m;
    size.current = scale;
    const letGo = holdPage(ball.current!);
    return () => {
      letGo();
      m.dispose();
      scale.stop();
    };
  }, [geo]);

  const lift = (value: number) =>
    size.current?.to(value, { config: { damping: 1, response: 0.2 } });

  const drag = useDrag({
    axis: "both",
    threshold: 3,
    onPress: () => {
      motion.current?.press();
      lift(1.1);
      onLetGo(() => lift(1));
    },
    onStart: ({ x, y }) => motion.current?.grab(x, y),
    onMove: ({ x, y }) => motion.current?.drag(x, y),
    onEnd: ({ vx, vy }) => motion.current?.release(vx, vy),
  });

  const onKeyDown = (event: KeyboardEvent) => {
    const m = motion.current;
    if (!m) return;
    const max = geo.routes[m.branch].length;
    const next = sliderKey(event.key, m.heading(), { min: 0, max, step: max / 20 });
    if (next === null) return;
    event.preventDefault();
    m.travel(m.branch, next);
  };

  const go = (branch: number) =>
    motion.current?.travel(branch, geo.routes[branch].length);

  /* The whole row is the target, and shows its outline on keyboard focus. */
  const target = {
    rx: 16,
    fill: "transparent",
    strokeWidth: 2,
    className: "stroke-transparent group-focus-visible:stroke-ink",
  };

  // The wide drawing shrinks on a tablet, so its labels start larger there.
  const roomy = useMediaQuery("(min-width: 1100px)");
  const text = (on: boolean) => ({
    fontSize: geo === WIDE ? (roomy ? 19 : 23) : 15,
    fontWeight: on ? 600 : 400,
    letterSpacing: "-0.01em",
    fill: on ? "var(--ink)" : "var(--ink-2)",
  });

  return (
    <svg
      ref={svg}
      className="figure"
      viewBox={`0 0 ${geo.width} ${geo.height}`}
      role="group"
      aria-label="A learning path that climbs from foundation subjects to three advanced areas"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <g aria-hidden="true">
        {/* The track: one outline under one fill, so every junction merges. */}
        {[
          { grow: 4, tone: "var(--mute)" },
          { grow: 0, tone: "var(--raised)" },
        ].map(({ grow, tone }) => (
          <g key={tone} stroke={tone} strokeWidth={geo.track + grow}>
            {geo.routes.map((route) => (
              <path key={route.d} d={route.d} />
            ))}
            {geo.ends.map(({ dock }) => (
              <circle
                key={`${dock.x} ${dock.y}`}
                cx={dock.x}
                cy={dock.y}
                r={geo.dock + grow / 2}
                fill={tone}
                stroke="none"
              />
            ))}
          </g>
        ))}
        <path ref={travelled} stroke="var(--ink)" strokeWidth={geo.track + 4} />
        {geo.stations.map((station, i) => {
          const pos = at(geo.routes[1], station.at);
          const on = progress.passed > i;
          return (
            <g key={STATIONS[i]}>
              <circle
                cx={pos.x}
                cy={pos.y}
                r={on ? 5 : 6}
                fill={on ? "var(--bg)" : "none"}
                stroke={on ? "none" : "var(--ink-3)"}
                strokeWidth="2"
              />
              <text
                x={station.label.x}
                y={station.label.y}
                textAnchor={station.anchor}
                style={text(on)}
              >
                {STATIONS[i]}
              </text>
            </g>
          );
        })}
        <text
          x={geo.start.label.x}
          y={geo.start.label.y}
          textAnchor={geo.start.anchor}
          style={{ ...text(true), fontSize: geo === WIDE ? (roomy ? 21 : 25) : 17 }}
        >
          Foundation
        </text>
      </g>

      {geo.ends.map((end, i) => {
        const on = progress.branch === i;
        const here = on && progress.arrived;
        const [first, second] = AREAS[i];
        return (
          <g
            key={first}
            role="button"
            tabIndex={0}
            aria-label={`Go to ${first} ${second}`}
            aria-pressed={here}
            className="group"
            style={{ outline: "none" }}
            onMouseDown={focusQuietly}
            onClick={() => go(i)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              go(i);
            }}
          >
            {end.stacked ? (
              <rect
                x={end.dock.x - 57}
                y={6}
                width="114"
                height={end.dock.y + geo.dock}
                {...target}
              />
            ) : (
              <rect
                x={end.dock.x - geo.dock - 10}
                y={end.dock.y - 58}
                width="394"
                height="116"
                {...target}
              />
            )}
            <circle
              cx={end.dock.x}
              cy={end.dock.y}
              r={geo.dock - 11}
              stroke={on ? "var(--ink)" : "var(--ink-3)"}
              strokeWidth="2"
            />
            <g
              transform={`translate(${end.glyph.x} ${end.glyph.y}) scale(${end.stacked ? 0.92 : 1.16})`}
              style={{ color: on ? "var(--ink)" : "var(--ink-3)" }}
              stroke="currentColor"
            >
              <Glyph area={i} />
            </g>
            <text
              x={end.label.x}
              y={end.label.y - (end.stacked || roomy ? 0 : 13)}
              textAnchor={end.anchor}
              style={text(on)}
            >
              {end.stacked || !roomy ? (
                <>
                  {first}
                  <tspan x={end.label.x} dy="1.2em">
                    {second}
                  </tspan>
                </>
              ) : (
                `${first} ${second}`
              )}
            </text>
          </g>
        );
      })}

      <g
        ref={ball}
        {...drag}
        onMouseDown={focusQuietly}
        data-fig="path"
        className="group grab drag-both"
        style={{ outline: "none" }}
        role="slider"
        tabIndex={0}
        aria-label="Your place on the learning path"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={0}
        onKeyDown={onKeyDown}
      >
        <circle r={geo.hit} fill="transparent" />
        <circle
          r={geo.ball + 9}
          stroke="var(--ink)"
          strokeWidth="2"
          className="opacity-0 group-focus-visible:opacity-100"
        />
        <g ref={body}>
          <circle r={geo.ball + 4} fill="var(--raised)" />
          <circle r={geo.ball} fill="var(--fill)" />
          <path ref={seamRef} stroke="var(--on-fill)" strokeWidth="2.5" />
        </g>
      </g>
    </svg>
  );
}

/** A ball on a track. Drag it, throw it, and pick a branch at the fork. */
export default function LearningPath() {
  const wide = useMediaQuery("(min-width: 768px)");
  const geo = wide ? WIDE : COMPACT;
  return <Scene key={wide ? "wide" : "compact"} geo={geo} />;
}
