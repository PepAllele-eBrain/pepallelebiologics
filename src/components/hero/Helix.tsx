import { useEffect, useRef } from "react";
import { useDrag } from "../../lib/drag";
import { COMPLEMENT, type Base } from "../../lib/genetics";
import { useInView } from "../../lib/hooks";
import { Spring, SPRING, clamp, lerp, onFrame, prefersReducedMotion } from "../../lib/spring";

const COUNT = 27;
const TWIST = (2 * Math.PI) / 10.5; // B-DNA: about 10.5 base pairs a turn
const GROOVE = 2.45; // strands sit off-centre, giving a major and a minor groove
const SAMPLES = 5;

type Props = {
  dna: readonly Base[];
  codon: number;
  /** Width of the 27 lettered bases, in CSS px. The rest runs off screen. */
  span: number;
};

/**
 * The gene as a double helix. Turning a helix about its own axis looks like
 * sliding it along, so a horizontal drag tracks the pointer 1:1.
 */
export default function Helix({ dna, codon, span }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const active = useInView(canvas);
  const state = useRef({
    dna,
    codon,
    turn: 0.6,
    speed: 0,
    held: false,
    from: 0,
    size: { w: 0, h: 0, dpr: 1 },
  });
  const redraw = useRef<() => void>(() => {});
  const wake = useRef<() => void>(() => {});
  const glow = useRef<Spring[] | null>(null);
  const pop = useRef<Spring[] | null>(null);
  const pitch = span / COUNT;

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    const s = state.current;
    glow.current ??= Array.from({ length: 9 }, (_, i) => new Spring(i === s.codon ? 1 : 0));
    pop.current ??= Array.from({ length: COUNT }, () => new Spring(1));

    const draw = () => {
      const { w, h, dpr } = s.size;
      if (!w || !pitch) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.lineCap = "round";
      const radius = Math.min(h * 0.39, pitch * 4.2);
      const cy = h / 2;
      const left = (w - span) / 2;
      const thick = clamp(pitch * 0.2, 2.5, 8);
      const x = (n: number) => left + (n + 0.5) * pitch;
      const first = Math.floor(-left / pitch) - 2;
      const end = Math.ceil((w - left) / pitch) + 2;

      type Piece = { z: number; paint: () => void };
      const pieces: Piece[] = [];
      const lit = (n: number) => {
        const c = Math.floor(n / 3);
        return n >= 0 && n < COUNT ? 0.48 + 0.52 * (glow.current![c]?.value ?? 0) : 0.2;
      };
      const tone = (z: number, light: number) => {
        // The chosen codon stays bright all the way round, so it can be followed.
        const depth = clamp((z + 1.15) / 2.15, 0, 1);
        const floor = clamp((light - 0.5) * 1.2, 0, 0.6);
        const v = Math.round(lerp(38, 250, lerp(floor, 1, depth) * light));
        return `rgb(${v} ${v} ${v})`;
      };
      const line = (
        x1: number, y1: number, x2: number, y2: number,
        z: number, width: number, light: number,
      ) => {
        pieces.push({
          z,
          paint: () => {
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.strokeStyle = tone(z, light);
            ctx.lineWidth = width;
            ctx.stroke();
          },
        });
      };

      for (const phase of [0, GROOVE]) {
        for (let i = first * SAMPLES; i < end * SAMPLES; i++) {
          const a = i / SAMPLES;
          const b = (i + 1) / SAMPLES;
          const ta = a * TWIST - s.turn + phase;
          const tb = b * TWIST - s.turn + phase;
          const z = Math.sin((ta + tb) / 2);
          line(
            x(a), cy + Math.cos(ta) * radius, x(b), cy + Math.cos(tb) * radius,
            z, thick * (1 + z * 0.28), Math.max(lit(Math.round(a)), 0.26),
          );
        }
      }
      for (let n = first; n < end; n++) {
        const inGene = n >= 0 && n < COUNT;
        const scale = inGene ? pop.current![n].value : 1;
        const t1 = n * TWIST - s.turn;
        const t2 = t1 + GROOVE;
        const y1 = cy + Math.cos(t1) * radius;
        const y2 = cy + Math.cos(t2) * radius;
        const z1 = Math.sin(t1);
        const z2 = Math.sin(t2);
        // Purines (A, G) are the larger bases, so their half of the rung is longer.
        const base = inGene ? s.dna[n] : n % 2 ? "A" : "C";
        const split = base === "A" || base === "G" ? 0.56 : 0.44;
        const other = COMPLEMENT[base];
        const my = lerp(y1, y2, split);
        const mz = lerp(z1, z2, split);
        const gap = 0.035;
        const light = lit(n);
        const width = thick * 0.62 * scale;
        line(x(n), lerp(y1, y2, 0.04), x(n), lerp(y1, my, (1 - gap) * scale), (z1 + mz) / 2 - 0.05, width, light);
        line(
          x(n), lerp(y2, y1, 0.04), x(n), lerp(y2, my, (1 - gap) * scale),
          (z2 + mz) / 2 - 0.05, width * (other === "A" || other === "G" ? 1 : 0.8), light * 0.72,
        );
      }
      pieces.sort((a, b) => a.z - b.z);
      for (const piece of pieces) piece.paint();

      // Let the ends dissolve instead of stopping at the edge of the screen.
      ctx.globalCompositeOperation = "destination-out";
      const fade = Math.max(left, 24) + pitch;
      for (const [x0, x1] of [[0, fade], [w, w - fade]]) {
        const g = ctx.createLinearGradient(x0, 0, x1, 0);
        g.addColorStop(0, "rgb(0 0 0 / 1)");
        g.addColorStop(1, "rgb(0 0 0 / 0)");
        ctx.fillStyle = g;
        ctx.fillRect(Math.min(x0, x1), 0, fade, h);
      }
      ctx.globalCompositeOperation = "source-over";
    };
    redraw.current = draw;
    [...glow.current, ...pop.current].forEach((spring) => {
      spring.onChange = draw;
    });

    const observer = new ResizeObserver(() => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      s.size = { w: el.clientWidth, h: el.clientHeight, dpr };
      el.width = Math.round(s.size.w * dpr);
      el.height = Math.round(s.size.h * dpr);
      draw();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [pitch, span]);

  // Momentum: decays like a scroll and stops computing once it is still.
  useEffect(() => {
    if (!active) return;
    const s = state.current;
    let off: (() => void) | null = null;
    wake.current = () => {
      if (off) return;
      off = onFrame((dt) => {
        if (s.held) return;
        s.turn += s.speed * dt;
        s.speed *= Math.pow(0.998, dt * 1000);
        redraw.current();
        if (Math.abs(s.speed) < 0.02) {
          s.speed = 0;
          off?.();
          off = null;
        }
      });
    };
    if (s.speed) wake.current();
    return () => {
      off?.();
      wake.current = () => {};
    };
  }, [active]);

  // One opening turn, so it is plain that the helix moves.
  useEffect(() => {
    const s = state.current;
    if (!active || prefersReducedMotion() || s.from) return;
    s.from = 1;
    s.speed = 5;
    wake.current();
  }, [active]);

  useEffect(() => {
    const s = state.current;
    dna.forEach((base, n) => {
      if (s.dna[n] === base) return;
      const spring = pop.current![n];
      spring.set(0.1);
      spring.to(1, { config: SPRING.flick });
    });
    s.dna = dna;
    redraw.current();
  }, [dna]);

  useEffect(() => {
    state.current.codon = codon;
    glow.current!.forEach((spring, i) => spring.to(i === codon ? 1 : 0));
  }, [codon]);

  const perPx = TWIST / (pitch || 1);
  const start = useRef(0);
  const drag = useDrag({
    axis: "x",
    onPress: () => {
      const s = state.current;
      s.held = true;
      s.speed = 0;
      start.current = s.turn;
    },
    onMove: ({ dx }) => {
      state.current.turn = start.current + dx * perPx;
      redraw.current();
    },
    onEnd: ({ vx }) => {
      const s = state.current;
      s.held = false;
      if (prefersReducedMotion()) return;
      s.speed = clamp(vx * perPx, -40, 40);
      wake.current();
    },
    onTap: () => {
      state.current.held = false;
    },
    onCancel: () => {
      state.current.held = false;
    },
  });

  return (
    <canvas
      ref={canvas}
      aria-hidden="true"
      {...drag}
      className="grab drag-x block h-full w-full"
    />
  );
}
