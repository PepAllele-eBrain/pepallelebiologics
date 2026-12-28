import { useEffect, useRef } from "react";

/**
 * A small spring engine using Apple's two designer-facing parameters:
 *   damping  - 1 settles without overshoot, below 1 bounces
 *   response - seconds; lower is snappier (this is not a duration)
 *
 * Every animation starts from the live value and keeps its velocity, so any
 * motion can be grabbed, redirected or reversed at any moment.
 */
export type SpringConfig = { damping: number; response: number };

export const SPRING = {
  /** Default for interface changes the user did not throw. */
  ui: { damping: 1, response: 0.35 },
  /** Repositioning something larger. */
  move: { damping: 1, response: 0.45 },
  /** Only after a flick or a throw. */
  flick: { damping: 0.8, response: 0.4 },
  /** Sheets and drawers. */
  sheet: { damping: 0.85, response: 0.35 },
} satisfies Record<string, SpringConfig>;

const reducedQuery =
  typeof window === "undefined"
    ? null
    : window.matchMedia("(prefers-reduced-motion: reduce)");

export const prefersReducedMotion = () => reducedQuery?.matches ?? false;

/* One shared, display-synced clock for everything that moves. */
type Tick = (dt: number, now: number) => void;
const ticks = new Set<Tick>();
let frame = 0;
let last = 0;

function loop(now: number) {
  const dt = Math.min((now - last) / 1000, 1 / 24);
  last = now;
  for (const tick of [...ticks]) {
    // One faulty animation must not stop the clock for all the others.
    try {
      tick(dt, now);
    } catch (error) {
      ticks.delete(tick);
      reportError(error);
    }
  }
  frame = ticks.size ? requestAnimationFrame(loop) : 0;
}

/** Run `tick` every frame until the returned function is called. */
export function onFrame(tick: Tick) {
  ticks.add(tick);
  if (!frame) {
    last = performance.now();
    frame = requestAnimationFrame(loop);
  }
  return () => {
    ticks.delete(tick);
  };
}

export class Spring {
  value: number;
  velocity = 0;
  target: number;
  config: SpringConfig;
  onChange: (value: number) => void;
  private off: (() => void) | null = null;

  constructor(
    value: number,
    onChange: (value: number) => void = () => {},
    config: SpringConfig = SPRING.ui,
  ) {
    this.value = value;
    this.target = value;
    this.onChange = onChange;
    this.config = config;
  }

  get moving() {
    return this.off !== null;
  }

  /** Place the value directly. Use during a drag for 1:1 tracking. */
  set(value: number) {
    this.stop();
    this.value = value;
    this.target = value;
    this.velocity = 0;
    this.onChange(value);
  }

  /** Spring to `target`, keeping current velocity unless one is handed over. */
  to(target: number, options: { velocity?: number; config?: SpringConfig } = {}) {
    if (options.config) this.config = options.config;
    if (options.velocity !== undefined) this.velocity = options.velocity;
    this.target = target;
    if (prefersReducedMotion()) {
      this.set(target);
      return;
    }
    if (!this.off) this.off = onFrame((dt) => this.step(dt));
  }

  /** Freeze where it is on screen right now. */
  stop() {
    this.off?.();
    this.off = null;
  }

  /* Closed-form damped oscillator, so it stays stable at any frame rate. */
  private step(dt: number) {
    const { damping, response } = this.config;
    const w = (2 * Math.PI) / response;
    const x = this.value - this.target;
    const v = this.velocity;
    let nextX: number;
    let nextV: number;
    if (damping >= 1) {
      const c = v + w * x;
      const e = Math.exp(-w * dt);
      nextX = (x + c * dt) * e;
      nextV = (c - w * (x + c * dt)) * e;
    } else {
      const wd = w * Math.sqrt(1 - damping * damping);
      const e = Math.exp(-damping * w * dt);
      const cos = Math.cos(wd * dt);
      const sin = Math.sin(wd * dt);
      const b = (v + damping * w * x) / wd;
      nextX = e * (x * cos + b * sin);
      nextV = e * (v * cos - (w * x + damping * v) * (w / wd) * sin);
    }
    this.value = this.target + nextX;
    this.velocity = nextV;
    const scale = Math.max(1, Math.abs(this.target));
    if (Math.abs(nextX) < 0.0005 * scale && Math.abs(nextV) < 0.005 * scale) {
      this.value = this.target;
      this.velocity = 0;
      this.stop();
    }
    this.onChange(this.value);
  }
}

/** A Spring that lives as long as the component. `onChange` may be inline. */
export function useSpring(
  initial: number,
  onChange: (value: number) => void,
  config: SpringConfig = SPRING.ui,
): Spring {
  const latest = useRef(onChange);
  const ref = useRef<Spring | null>(null);
  if (ref.current === null) {
    ref.current = new Spring(initial, (v) => latest.current(v), config);
  }
  useEffect(() => {
    latest.current = onChange;
  });
  useEffect(() => {
    const spring = ref.current!;
    spring.onChange(spring.value);
    return () => spring.stop();
  }, []);
  return ref.current;
}

/** Where a throw would come to rest, using scroll-style deceleration. */
export function project(velocity: number, deceleration = 0.998) {
  return ((velocity / 1000) * deceleration) / (1 - deceleration);
}

/** Progressive resistance past an edge. */
export function rubberband(overshoot: number, dimension: number, constant = 0.55) {
  return (
    (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot))
  );
}

/** Clamp to a range, but give a little past either end. */
export function softClamp(value: number, min: number, max: number, dimension: number) {
  if (value < min) return min + rubberband(value - min, dimension);
  if (value > max) return max + rubberband(value - max, dimension);
  return value;
}

export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
