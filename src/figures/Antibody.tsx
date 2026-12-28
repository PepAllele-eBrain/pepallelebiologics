import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
} from "react";
import {
  sliderKey,
  svgPoint,
  svgScale,
  useDrag,
  type DragHandlers,
  type DragInfo,
} from "../lib/drag";
import { SPRING, Spring, clamp, project, softClamp } from "../lib/spring";
import { afterPress } from "./afterPress";
import type { FigureProps } from "./types";

/* Geometry, in viewBox units. An arm is drawn pointing straight up from its
   hinge, heavy chain on the axis and light chain on the outside. */
const HINGE_Y = 201;
const HINGE_X = [225, 255] as const;
const SIDE = [-1, 1] as const;
const WIDE = 38;
const LIGHT = 43;
const NEAR = 18;
const TALL = 54;
const GAP = 5;
const TIP = NEAR + TALL * 2 + GAP;
/* The binding site sits on the seam between the two variable domains. */
const SITE_X = LIGHT / 2;
const SITE_R = TIP - 8;
const KNOB = 13;
const BODY = 30;
/* From the centre of an antigen to the centre of its epitope. */
const REACH = 41;

const MIN = 22;
const MAX = 80;
/* How close an epitope must come to be caught, and how far a bound antigen
   must be pulled to come free. */
const CATCH = 34;
const LET_GO = 62;

const RAD = Math.PI / 180;
const ARMS = [0, 1] as const;
const START_ANGLE = [26, 46] as const;

type Point = { x: number; y: number };
const ANTIGENS = [
  { fits: true, x: 58, y: 140, name: "First antigen" },
  { fits: true, x: 0, y: 0, name: "Second antigen" },
  { fits: false, x: 396, y: 296, name: "Unrelated antigen" },
] as const;
const BOUND_AT_START: readonly (number | null)[] = [null, 1, null];

const FOLLOW = { damping: 1, response: 0.12 };
const NUDGE = { damping: 1, response: 0.24 };

const wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;

/** From arm coordinates to the page. */
function onArm(arm: number, angle: number, x: number, r: number): Point {
  const a = angle * RAD * SIDE[arm];
  const lx = x * SIDE[arm];
  return {
    x: HINGE_X[arm] + lx * Math.cos(a) + r * Math.sin(a),
    y: HINGE_Y + lx * Math.sin(a) - r * Math.cos(a),
  };
}
const siteOf = (arm: number, angle: number) => onArm(arm, angle, SITE_X, SITE_R);
const dockOf = (arm: number, angle: number) =>
  onArm(arm, angle, SITE_X, SITE_R + REACH);
const dockTurn = (arm: number, angle: number) => wrap(angle * SIDE[arm] + 180);

/** Angle of a point about an arm's hinge, measured outward from vertical. */
const bearing = (arm: number, p: Point) =>
  Math.atan2((p.x - HINGE_X[arm]) * SIDE[arm], HINGE_Y - p.y) / RAD;

/** The arm angle that lines the binding site up with a point. */
const aim = (arm: number, p: Point) => {
  const r = Math.hypot(p.x - HINGE_X[arm], p.y - HINGE_Y);
  return bearing(arm, p) - Math.asin(clamp(SITE_X / Math.max(40, r), -1, 1)) / RAD;
};

/** Push a point out of a capsule. */
function clear(p: Point, a: Point, b: Point, distance: number): Point {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  const nx = p.x - a.x - t * dx;
  const ny = p.y - a.y - t * dy;
  const d = Math.hypot(nx, ny) || 0.01;
  if (d >= distance) return p;
  return { x: p.x + (nx / d) * (distance - d), y: p.y + (ny / d) * (distance - d) };
}

/** A slightly irregular globular outline, flat where the epitope sits. */
const contour = (lobes: number, phase: number, size: number, from: number, to: number) =>
  Array.from({ length: 49 }, (_, i) => {
    const a = (from + ((to - from) * i) / 48) * Math.PI * 2;
    const back = (1 + Math.cos(a - Math.PI)) / 2;
    const r = size * (BODY + back * (2 + 3.2 * Math.cos(lobes * a + phase)));
    return `${i ? "L" : "M"}${(r * Math.sin(a)).toFixed(1)} ${(-r * Math.cos(a)).toFixed(1)}`;
  }).join("");
/* The outline, then contour lines following it round the far side. */
const blob = (lobes: number, phase: number) => ({
  outline: `${contour(lobes, phase, 1, 0, 1)}Z`,
  relief:
    contour(lobes, phase, 0.78, 0.22, 0.72) +
    contour(lobes, phase, 0.56, 0.3, 0.66) +
    contour(lobes, phase, 0.34, 0.38, 0.6),
});
const BODIES = [blob(5, 0.4), blob(5, 0.4), blob(4, 1.2)];

const arc = (arm: number) => {
  const a = onArm(arm, MIN, SITE_X, SITE_R);
  const b = onArm(arm, MAX, SITE_X, SITE_R);
  const r = Math.hypot(SITE_X, SITE_R);
  const tick = (angle: number) => {
    const p = onArm(arm, angle, SITE_X, SITE_R - 7);
    const q = onArm(arm, angle, SITE_X, SITE_R + 7);
    return `M${p.x} ${p.y}L${q.x} ${q.y}`;
  };
  return `M${a.x} ${a.y}A${r} ${r} 0 0 ${arm} ${b.x} ${b.y}${tick(MIN)}${tick(MAX)}`;
};

type Body = { x: Spring; y: Spring; turn: Spring; at: Point };
type World = {
  arms: Spring[];
  /** `at` is where a free antigen rests; the springs are offsets from it, or
      from the binding site while bound. */
  bodies: Body[];
  bound: (number | null)[];
  held: Set<number>;
};

/** An SVG group that can be dragged. */
function Draggable({
  handlers,
  ...props
}: { handlers: DragHandlers } & ComponentProps<"g">) {
  return (
    <g
      {...props}
      {...useDrag(handlers)}
      onMouseDown={(event) => event.preventDefault()}
    />
  );
}

export default function Antibody({ active }: FigureProps) {
  const svg = useRef<SVGSVGElement>(null);
  const armEls = useRef<(SVGGElement | null)[]>([]);
  const bodyEls = useRef<(SVGGElement | null)[]>([]);
  const arcEls = useRef<(SVGPathElement | null)[]>([]);
  const world = useRef<World | null>(null);
  /* One of each per part, so two fingers can hold two parts. */
  const armGrab = useRef([0, 0]);
  const armTouch = useRef([false, false]);
  const bodyGrab = useRef(ANTIGENS.map(() => ({ x: 0, y: 0 })));
  const [bound, setBound] = useState(BOUND_AT_START);

  const anchor = (w: World, i: number): Point => {
    const arm = w.bound[i];
    return arm === null ? w.bodies[i].at : dockOf(arm, w.arms[arm].value);
  };
  const shown = (w: World, i: number): Point => {
    const a = anchor(w, i);
    return { x: a.x + w.bodies[i].x.value, y: a.y + w.bodies[i].y.value };
  };
  const shownTurn = (w: World, i: number) => {
    const arm = w.bound[i];
    const base = arm === null ? 0 : dockTurn(arm, w.arms[arm].value);
    return base + w.bodies[i].turn.value;
  };
  const taken = (w: World, arm: number) => w.bound.includes(arm);

  const draw = () => {
    const w = world.current;
    if (!w) return;
    for (const arm of ARMS) {
      const el = armEls.current[arm];
      const turn = w.arms[arm].value * SIDE[arm];
      el?.setAttribute(
        "transform",
        `translate(${HINGE_X[arm]} ${HINGE_Y}) rotate(${turn.toFixed(2)})`,
      );
      // Labels stay upright while the arm turns under them.
      el?.querySelectorAll("text").forEach((t) =>
        t.setAttribute("transform", `rotate(${(-turn).toFixed(2)} ${t.dataset.x} ${t.dataset.y})`),
      );
      const v = Math.round(clamp(w.arms[arm].target, MIN, MAX));
      el?.setAttribute("aria-valuenow", String(v));
      el?.setAttribute(
        "aria-valuetext",
        `${v} degrees from upright, ${taken(w, arm) ? "antigen bound" : "binding site open"}`,
      );
    }
    ANTIGENS.forEach((_, i) => {
      const p = shown(w, i);
      bodyEls.current[i]?.setAttribute(
        "transform",
        `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${shownTurn(w, i).toFixed(2)})`,
      );
    });
  };

  /** Change what an antigen is resting on without moving it on screen. */
  const reanchor = (
    w: World,
    i: number,
    change: () => void,
    config = SPRING.ui as { damping: number; response: number },
    velocity?: Point,
  ) => {
    const body = w.bodies[i];
    const before = shown(w, i);
    const turn = shownTurn(w, i);
    change();
    const base = anchor(w, i);
    body.x.value = before.x - base.x;
    body.y.value = before.y - base.y;
    body.x.to(0, { config, velocity: velocity?.x });
    body.y.to(0, { config, velocity: velocity?.y });
    const arm = w.bound[i];
    body.turn.value =
      arm === null ? wrap(turn) : wrap(turn - dockTurn(arm, w.arms[arm].value));
    if (arm !== null) body.turn.to(0, { config });
  };

  const bind = (w: World, i: number, arm: number, velocity?: Point) => {
    reanchor(w, i, () => (w.bound[i] = arm), velocity ? SPRING.flick : SPRING.ui, velocity);
    setBound([...w.bound]);
  };

  /** Turn a free antigen so its epitope faces the nearest hinge. */
  const face = (w: World, i: number) => {
    const { at, turn } = w.bodies[i];
    const arm = at.x < 240 ? 0 : 1;
    const want = Math.atan2(HINGE_X[arm] - at.x, at.y - HINGE_Y) / RAD;
    turn.value = want + wrap(turn.value - want);
    turn.to(want, { config: SPRING.move });
  };

  /** The nearest place to rest without overlapping anything. */
  const settle = (w: World, i: number, from: Point): Point => {
    let p = from;
    const room = ANTIGENS[i].fits ? 76 : 96;
    for (let n = 0; n < 14; n++) {
      p = clear(p, { x: 240, y: 232 }, { x: 240, y: 330 }, room);
      for (const arm of ARMS) {
        const angle = w.arms[arm].value;
        const near = onArm(arm, angle, SITE_X, NEAR + 30);
        p = clear(p, near, onArm(arm, angle, SITE_X, TIP - 40), room);
      }
      ANTIGENS.forEach((_, j) => {
        if (j === i) return;
        const other = w.bound[j] === null ? w.bodies[j].at : shown(w, j);
        p = clear(p, other, other, 74);
      });
      p = { x: clamp(p.x, 52, 428), y: clamp(p.y, 52, 308) };
    }
    return p;
  };

  const epitope = (p: Point, turn: number): Point => ({
    x: p.x + REACH * Math.sin(turn * RAD),
    y: p.y - REACH * Math.cos(turn * RAD),
  });

  /** Which open binding site, if any, an antigen at `p` would fall into. */
  const reach = (w: World, i: number, p: Point, range: number) => {
    if (!ANTIGENS[i].fits) return null;
    let best: number | null = null;
    let least = range;
    for (const arm of ARMS) {
      if (taken(w, arm)) continue;
      const angle = w.arms[arm].value;
      const site = siteOf(arm, angle);
      const turn = Math.atan2(HINGE_X[arm] - p.x, p.y - HINGE_Y) / RAD;
      const e = epitope(p, turn);
      const d = Math.hypot(e.x - site.x, e.y - site.y);
      if (d < least) {
        least = d;
        best = arm;
      }
    }
    return best;
  };

  /** Catch, or shoulder aside, whatever a moving arm runs into. */
  const sweep = () => {
    const w = world.current;
    if (!w) return;
    ANTIGENS.forEach((_, i) => {
      if (w.bound[i] !== null || w.held.has(i)) return;
      const arm = reach(w, i, shown(w, i), CATCH);
      if (arm !== null) return bind(w, i, arm);
      const { at } = w.bodies[i];
      const to = settle(w, i, at);
      if (Math.hypot(to.x - at.x, to.y - at.y) > 0.5) {
        reanchor(w, i, () => (w.bodies[i].at = to), NUDGE);
        face(w, i);
      }
    });
  };

  useLayoutEffect(() => {
    if (!world.current) {
      const w: World = {
        arms: START_ANGLE.map((a) => new Spring(a)),
        bodies: ANTIGENS.map(({ x, y }) => ({
          x: new Spring(0),
          y: new Spring(0),
          turn: new Spring(0),
          at: { x, y },
        })),
        bound: [...BOUND_AT_START],
        held: new Set(),
      };
      world.current = w;
      ANTIGENS.forEach((_, i) => {
        const { at, turn } = w.bodies[i];
        const arm = at.x < 240 ? 0 : 1;
        if (w.bound[i] === null)
          turn.set(Math.atan2(HINGE_X[arm] - at.x, at.y - HINGE_Y) / RAD);
      });
    }
    const w = world.current;
    for (const arm of w.arms)
      arm.onChange = () => {
        sweep();
        draw();
      };
    for (const b of w.bodies) for (const s of [b.x, b.y, b.turn]) s.onChange = draw;
    draw();
  });

  useEffect(
    () => () => {
      const w = world.current;
      w?.arms.forEach((s) => s.stop());
      w?.bodies.forEach((b) => [b.x, b.y, b.turn].forEach((s) => s.stop()));
    },
    [],
  );

  // Nothing here moves by itself. Off screen, let anything in flight land.
  useEffect(() => {
    const w = world.current;
    if (active || !w) return;
    for (const s of [...w.arms, ...w.bodies.flatMap((b) => [b.x, b.y, b.turn])])
      if (s.moving) s.set(s.target);
  }, [active]);

  const at = ({ x, y }: { x: number; y: number }) =>
    svg.current ? svgPoint(svg.current, x, y) : { x: 0, y: 0 };
  const unitVelocity = ({ vx, vy }: DragInfo) => {
    const k = svg.current ? svgScale(svg.current) : 1;
    return { x: vx / k, y: vy / k };
  };

  /** Let go of an arm: carry the throw, and settle on an antigen if near one. */
  const releaseArm = (w: World, arm: number, velocity: number) => {
    const spring = w.arms[arm];
    let to = clamp(spring.value + project(velocity, 0.99), MIN, MAX);
    if (!taken(w, arm)) {
      let least = 24;
      ANTIGENS.forEach(({ fits }, i) => {
        if (!fits || w.bound[i] !== null) return;
        const p = w.bodies[i].at;
        const angle = clamp(aim(arm, p), MIN, MAX);
        const d = dockOf(arm, angle);
        if (Math.hypot(d.x - p.x, d.y - p.y) > CATCH) return;
        if (Math.abs(angle - to) < least) {
          least = Math.abs(angle - to);
          to = angle;
        }
      });
    }
    spring.to(to, {
      velocity,
      config: Math.abs(velocity) > 80 ? SPRING.flick : SPRING.move,
    });
  };

  const lightArc = (arm: number, on: boolean) => {
    const el = arcEls.current[arm];
    if (el) el.style.stroke = on ? "var(--ink)" : "var(--mute)";
  };

  const armHandlers = (arm: number): DragHandlers => ({
    // Fingers claim the arm sideways, so the page can still scroll.
    get axis() {
      return armTouch.current[arm] ? ("x" as const) : ("both" as const);
    },
    threshold: 3,
    onPress: (_, event) => {
      armTouch.current[arm] = event.pointerType !== "mouse";
      const spring = world.current?.arms[arm];
      spring?.stop();
      lightArc(arm, true);
      afterPress(() => {
        lightArc(arm, false);
        if (spring && !spring.moving) spring.to(spring.target);
      });
    },
    onStart: (info) => {
      const w = world.current;
      if (w) armGrab.current[arm] = w.arms[arm].value - bearing(arm, at(info));
    },
    onMove: (info) => {
      world.current?.arms[arm].set(
        softClamp(bearing(arm, at(info)) + armGrab.current[arm], MIN, MAX, 16),
      );
    },
    onEnd: (info) => {
      const w = world.current;
      if (!w) return;
      const p = at(info);
      const v = unitVelocity(info);
      const dx = p.x - HINGE_X[arm];
      const dy = p.y - HINGE_Y;
      const r2 = Math.max(1600, dx * dx + dy * dy);
      releaseArm(w, arm, (((dx * v.y - dy * v.x) / r2) * SIDE[arm]) / RAD);
    },
    onTap: () => {
      const w = world.current;
      if (w) releaseArm(w, arm, 0);
    },
  });

  const armKey = (arm: number) => (event: KeyboardEvent) => {
    const w = world.current;
    if (!w) return;
    const next = sliderKey(event.key, w.arms[arm].target, { min: MIN, max: MAX, step: 4 });
    if (next === null) return;
    event.preventDefault();
    w.arms[arm].to(next, { config: SPRING.ui });
  };

  /** Bind to the nearest open arm, or come free. */
  const toggle = (i: number) => {
    const w = world.current;
    if (!w) return;
    const arm = w.bound[i];
    const body = w.bodies[i];
    if (arm !== null) {
      const angle = w.arms[arm].value;
      const away = onArm(arm, angle, SITE_X, SITE_R + REACH + 44);
      reanchor(w, i, () => {
        w.bound[i] = null;
        body.at = settle(w, i, away);
      }, SPRING.move);
      face(w, i);
      setBound([...w.bound]);
      return;
    }
    const open = ARMS.filter((a) => !taken(w, a)).sort(
      (a, b) =>
        Math.hypot(body.at.x - HINGE_X[a], body.at.y - HINGE_Y) -
        Math.hypot(body.at.x - HINGE_X[b], body.at.y - HINGE_Y),
    )[0];
    if (!ANTIGENS[i].fits || open === undefined) {
      // Nowhere to go: a nudge towards the antibody, and back.
      body.x.to(0, { velocity: (240 - body.at.x) * 3, config: SPRING.flick });
      body.y.to(0, { velocity: (HINGE_Y - body.at.y) * 3, config: SPRING.flick });
      return;
    }
    const angle = clamp(aim(open, body.at), MIN, MAX);
    bind(w, i, open);
    w.arms[open].to(angle, { config: SPRING.move });
  };

  const bodyHandlers = (i: number): DragHandlers => ({
    threshold: 3,
    onPress: () => {
      const w = world.current;
      if (!w) return;
      const { x, y } = w.bodies[i];
      x.stop();
      y.stop();
      const arm = w.bound[i];
      if (arm !== null) w.arms[arm].stop();
      const ring = bodyEls.current[i]?.querySelector<SVGPathElement>("[data-body]");
      if (ring) ring.style.strokeWidth = "4.5";
      afterPress(() => {
        if (ring) ring.style.strokeWidth = "3";
        for (const s of arm === null ? [x, y] : [x, y, w.arms[arm]])
          if (!s.moving) s.to(s.target);
      });
    },
    onStart: (info) => {
      const w = world.current;
      if (!w) return;
      const p = shown(w, i);
      const pointer = at(info);
      bodyGrab.current[i] = { x: p.x - pointer.x, y: p.y - pointer.y };
      w.held.add(i);
      if (w.bound[i] === null) {
        w.bodies[i].at = p;
        w.bodies[i].x.set(0);
        w.bodies[i].y.set(0);
      }
    },
    onMove: (info) => {
      const w = world.current;
      if (!w) return;
      const pointer = at(info);
      const p = {
        x: softClamp(pointer.x + bodyGrab.current[i].x, 40, 440, 90),
        y: softClamp(pointer.y + bodyGrab.current[i].y, 40, 320, 90),
      };
      const body = w.bodies[i];
      const arm = w.bound[i];
      if (arm !== null) {
        // The arm swings to follow, and the bond stretches until it gives.
        w.arms[arm].set(softClamp(aim(arm, p), MIN, MAX, 16));
        const dock = dockOf(arm, w.arms[arm].value);
        const dx = p.x - dock.x;
        const dy = p.y - dock.y;
        if (Math.hypot(dx, dy) < LET_GO) {
          body.x.to(dx * 0.45, { config: FOLLOW });
          body.y.to(dy * 0.45, { config: FOLLOW });
          return;
        }
        reanchor(w, i, () => {
          w.bound[i] = null;
          body.at = p;
        }, NUDGE);
        releaseArm(w, arm, 0);
        setBound([...w.bound]);
      } else {
        body.at = p;
        const near = reach(w, i, p, CATCH);
        if (near !== null) return bind(w, i, near);
      }
      face(w, i);
      draw();
    },
    onEnd: (info) => {
      const w = world.current;
      if (!w) return;
      w.held.delete(i);
      const v = unitVelocity(info);
      const body = w.bodies[i];
      const arm = w.bound[i];
      const fast = Math.hypot(v.x, v.y) > 200;
      const config = fast ? SPRING.flick : SPRING.ui;
      if (arm !== null) {
        body.x.to(0, { velocity: v.x * 0.45, config });
        body.y.to(0, { velocity: v.y * 0.45, config });
        releaseArm(w, arm, 0);
        return;
      }
      const landing = {
        x: body.at.x + project(v.x, 0.99),
        y: body.at.y + project(v.y, 0.99),
      };
      const near = reach(w, i, landing, CATCH * 1.8);
      if (near !== null) return bind(w, i, near, fast ? v : undefined);
      reanchor(w, i, () => (body.at = settle(w, i, landing)), config, v);
      face(w, i);
    },
    onTap: () => toggle(i),
  });

  const bodyKey = (i: number) => (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    toggle(i);
  };

  const domain = (x: number, y: number, light: boolean, name: string, dx = 0, dy = 0) => (
    <>
      <rect
        x={x - WIDE / 2}
        y={y}
        width={WIDE}
        height={TALL}
        rx={14}
        fill={light ? "var(--mute)" : "var(--ink)"}
      />
      <text
        data-x={x + dx}
        data-y={y + TALL / 2 + dy}
        x={x + dx}
        y={y + TALL / 2 + dy + 5.5}
        textAnchor="middle"
        style={{
          fontSize: 15,
          fontWeight: 600,
          fill: light ? "var(--ink)" : "var(--surface)",
        }}
      >
        {name}
      </text>
    </>
  );

  return (
    <svg ref={svg} className="figure" viewBox="0 0 480 360">
      <g aria-hidden="true" fill="none" stroke="var(--mute)" strokeWidth={1.5}>
        {ARMS.map((arm) => (
          <path
            key={arm}
            ref={(el) => {
              arcEls.current[arm] = el;
            }}
            d={arc(arm)}
            strokeLinecap="round"
          />
        ))}
      </g>

      <g aria-hidden="true">
        {SIDE.map((side) => (
          <g key={side}>
            <path
              d={`M${240 + side * 15} ${HINGE_Y}L${240 + side * 20.5} ${HINGE_Y + 22}`}
              stroke="var(--ink)"
              strokeWidth={8}
              strokeLinecap="round"
            />
            {domain(240 + side * 20.5, 216, false, "CH2")}
            {domain(240 + side * 20.5, 216 + TALL + GAP, false, "CH3")}
          </g>
        ))}
        <path
          d={`M225 ${HINGE_Y}H255M227 ${HINGE_Y + 8}H253`}
          stroke="var(--ink)"
          strokeWidth={3}
        />
      </g>

      {ARMS.map((arm) => {
        const x = SIDE[arm] * LIGHT;
        const v = -TIP;
        const c = -NEAR - TALL;
        return (
          <Draggable
            key={arm}
            handlers={armHandlers(arm)}
            ref={(el) => {
              armEls.current[arm] = el;
            }}
            className="grab drag-x"
            role="slider"
            tabIndex={0}
            aria-label={arm ? "Right arm of the antibody" : "Left arm of the antibody"}
            aria-valuemin={MIN}
            aria-valuemax={MAX}
            aria-valuenow={START_ANGLE[arm]}
            onKeyDown={armKey(arm)}
          >
            <path
              d={`M0 0V${-NEAR - 10}`}
              stroke="var(--ink)"
              strokeWidth={8}
              strokeLinecap="round"
            />
            <path
              d={`M0 ${-NEAR - TALL + 14}V${-NEAR - TALL - 20}`}
              stroke="var(--ink)"
              strokeWidth={8}
            />
            <path
              d={`M${x} ${-NEAR - TALL + 14}V${-NEAR - TALL - 20}`}
              stroke="var(--mute)"
              strokeWidth={8}
            />
            {domain(0, c, false, "CH1")}
            {domain(x, c, true, "CL")}
            {domain(0, v, false, "VH", -3 * SIDE[arm], 7)}
            {domain(x, v, true, "VL", 3 * SIDE[arm], 7)}
            <path
              d={`M${x / 2 - 5} ${-NEAR - 14}h10`}
              stroke="var(--ink)"
              strokeWidth={3}
            />
            <circle cx={x / 2} cy={-SITE_R} r={KNOB + 3} fill="var(--surface)" />
          </Draggable>
        );
      })}

      {ANTIGENS.map(({ fits, name }, i) => (
        <Draggable
          key={name}
          handlers={bodyHandlers(i)}
          ref={(el) => {
            bodyEls.current[i] = el;
          }}
          className="grab drag-both"
          role="button"
          tabIndex={0}
          aria-label={
            fits
              ? `${name}, ${bound[i] === null ? "free. Bind it" : "bound. Release it"}`
              : `${name}. Its shape does not fit the binding sites`
          }
          onKeyDown={bodyKey(i)}
        >
          <circle r={36} fill="transparent" />
          {fits ? (
            <>
              <path d={`M0 -26V${-REACH}`} stroke="var(--ink)" strokeWidth={15} />
              <circle cy={-REACH} r={KNOB} fill="var(--ink)" />
            </>
          ) : (
            <path
              d="M-17 -24V-49L0 -36L17 -49V-24Z"
              fill="var(--ink)"
              stroke="var(--ink)"
              strokeWidth={3}
              strokeLinejoin="round"
            />
          )}
          <path
            data-body=""
            d={BODIES[i].outline}
            fill="var(--surface)"
            stroke="var(--ink)"
            strokeWidth={3}
            strokeLinejoin="round"
          />
          <path
            d={BODIES[i].relief}
            fill="none"
            stroke="var(--ink)"
            strokeWidth={1.5}
            strokeLinecap="round"
          />
        </Draggable>
      ))}
    </svg>
  );
}
