import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { sliderKey, svgScale, useDrag } from "../lib/drag";
import { SPRING, clamp, lerp, project, softClamp, useSpring } from "../lib/spring";
import { N, TECHNIQUES, X0, X1 } from "./spectraData";
import { afterPress } from "./afterPress";
import type { FigureProps } from "./types";

/* Page geometry, in viewBox units. The top strip is left for the tabs. */
const FLOOR = 312;
const START = -108;
const SNAP = 40;
/* Once overlaid, the scale opens up so the small difference can be read. */
const ZOOM = 1.9;

const xAt = (i: number) => X0 + ((X1 - X0) * i) / (N - 1);
const f1 = (n: number) => n.toFixed(1);

type Curves = { base: number; reference: Float64Array; biosimilar: Float64Array };

/** Path data for a trace, forwards or backwards. */
const line = (y: Float64Array, base: number, gain: number, back = false) => {
  let d = "";
  for (let n = 0; n < N; n++) {
    const i = back ? N - 1 - n : n;
    d += `${n ? "L" : "M"}${f1(xAt(i))} ${f1(base - y[i] * gain)}`;
  }
  return d;
};

export default function Spectra({ active }: FigureProps) {
  const id = useId();
  const [selected, setSelected] = useState(0);
  const svg = useRef<SVGSVGElement>(null);
  const reference = useRef<SVGPathElement>(null);
  const mass = useRef<SVGPathElement>(null);
  const biosimilar = useRef<SVGPathElement>(null);
  const grabLine = useRef<SVGPathElement>(null);
  const difference = useRef<SVGPathElement>(null);
  const moving = useRef<SVGGElement>(null);
  const ends = useRef<(SVGGElement | null)[]>([]);
  const knob = useRef<SVGGElement>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const bar = useRef<HTMLSpanElement>(null);

  const from = useRef<Curves | null>(null);
  const now = useRef<Curves | null>(null);
  const to = useRef(0);
  const grabbedAt = useRef(0);

  const draw = () => {
    const c = now.current;
    if (!c) return;
    const g = gain.value;
    const y = offset.value;
    const base = FLOOR - c.base;
    const r = line(c.reference, base, g);
    const b = line(c.biosimilar, base, g);
    reference.current?.setAttribute("d", r);
    mass.current?.setAttribute("d", `${r}V${f1(base)}H${X0}Z`);
    biosimilar.current?.setAttribute("d", b);
    grabLine.current?.setAttribute("d", b);
    moving.current?.setAttribute("transform", `translate(0 ${f1(y)})`);
    ends.current[0]?.setAttribute(
      "transform",
      `translate(${X1} ${f1(base - c.reference[N - 1] * g)})`,
    );
    ends.current[1]?.setAttribute(
      "transform",
      `translate(${X1} ${f1(base - c.biosimilar[N - 1] * g)})`,
    );
    // The gap between the traces only means something once they overlap.
    const near = clamp(1 - Math.abs(y) / SNAP, 0, 1);
    const gap = difference.current;
    if (!gap) return;
    gap.style.opacity = String(near);
    if (near > 0)
      gap.setAttribute(
        "d",
        `${r}${line(c.biosimilar, base + y, g, true).replace("M", "L")}Z`,
      );
  };

  const gain = useSpring(1, () => draw(), SPRING.move);

  const morph = useSpring(
    1,
    (t) => {
      const target = TECHNIQUES[to.current];
      const start = from.current ?? target;
      const mix = (key: "reference" | "biosimilar") =>
        target[key].map((v, i) => lerp(start[key][i], v, t));
      now.current = {
        base: lerp(start.base, target.base, t),
        reference: mix("reference"),
        biosimilar: mix("biosimilar"),
      };
      draw();
    },
    SPRING.move,
  );

  const offset = useSpring(START, (y) => {
    const open = Math.max(y, offset.target) > -SNAP ? ZOOM : 1;
    if (gain.target !== open) gain.to(open);
    draw();
    const at = Math.round((1 - clamp(offset.target, START, 0) / START) * 100);
    knob.current?.setAttribute("aria-valuenow", String(at));
    knob.current?.setAttribute(
      "aria-valuetext",
      at === 100 ? "Laid over the reference" : `${at} percent of the way to the reference`,
    );
  });

  const slide = useSpring(0, (t) => {
    const a = tabs.current[Math.floor(clamp(t, 0, 3))];
    const b = tabs.current[Math.ceil(clamp(t, 0, 3))];
    if (!a || !b || !bar.current) return;
    const k = clamp(t, 0, 3) % 1;
    const x = lerp(a.offsetLeft, b.offsetLeft, k);
    const w = lerp(a.offsetWidth, b.offsetWidth, k);
    bar.current.style.transform = `translateX(${x}px) scaleX(${w / 100})`;
  });

  // Tab widths change with the container, so the marker follows them.
  useLayoutEffect(() => {
    const strip = bar.current?.parentElement;
    if (!strip) return;
    const observer = new ResizeObserver(() => slide.onChange(slide.value));
    observer.observe(strip);
    return () => observer.disconnect();
  }, [slide]);

  // Nothing here moves by itself. Off screen, let anything in flight land.
  useLayoutEffect(() => {
    if (active) return;
    for (const s of [morph, offset, gain, slide]) if (s.moving) s.set(s.target);
  }, [active, morph, offset, gain, slide]);

  const choose = (index: number) => {
    if (index === selected) return;
    setSelected(index);
    from.current = now.current;
    to.current = index;
    morph.stop();
    morph.value = 0;
    morph.velocity = 0;
    morph.to(1);
    slide.to(index);
  };

  const onTabKey = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? TECHNIQUES.length - 1
          : step
            ? (selected + step + TECHNIQUES.length) % TECHNIQUES.length
            : null;
    if (next === null) return;
    event.preventDefault();
    choose(next);
    tabs.current[next]?.focus();
  };

  const drag = useDrag({
    axis: "y",
    threshold: 3,
    onPress: () => {
      offset.stop();
      grabbedAt.current = offset.value;
      knob.current?.querySelector("circle")?.setAttribute("r", "13");
      afterPress(() => {
        knob.current?.querySelector("circle")?.setAttribute("r", "10");
        if (!offset.moving) offset.to(offset.target);
      });
    },
    onMove: ({ dy }) => {
      const k = svg.current ? svgScale(svg.current) : 1;
      offset.set(softClamp(grabbedAt.current + dy / k, START, 0, 90));
    },
    onEnd: ({ vy }) => {
      const v = vy / (svg.current ? svgScale(svg.current) : 1);
      const landing = clamp(offset.value + project(v, 0.99), START, 0);
      offset.to(landing > -SNAP ? 0 : landing < START + SNAP ? START : landing, {
        velocity: v,
        config: Math.abs(v) > 200 ? SPRING.flick : SPRING.ui,
      });
    },
    onTap: () => {
      offset.to(offset.value > START / 2 ? 0 : START);
    },
  });

  const onKey = (event: KeyboardEvent) => {
    // Down lowers the trace, which is the way towards the reference.
    const key = { ArrowDown: "ArrowRight", ArrowUp: "ArrowLeft" }[event.key] ?? event.key;
    const next = sliderKey(key, offset.target, { min: START, max: 0, step: 14 });
    if (next === null) return;
    event.preventDefault();
    offset.to(next, { config: SPRING.ui });
  };

  const { from: x0, to: x1, unit, ticks, name } = TECHNIQUES[selected];

  return (
    <div className="relative h-full w-full">
      <div
        role="tablist"
        aria-label="Technique"
        className="absolute z-10 inset-x-[4%] top-[2%] flex justify-between"
        onKeyDown={onTabKey}
      >
        {TECHNIQUES.map((t, i) => (
          <button
            key={t.name}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${id}-${i}`}
            aria-selected={i === selected}
            aria-controls={`${id}-panel`}
            tabIndex={i === selected ? 0 : -1}
            className={`min-h-11 min-w-11 px-1 text-center text-[0.8125rem] leading-[1.15] font-medium sm:text-[0.9375rem] ${
              i === selected ? "text-ink" : "text-ink-3"
            }`}
            onClick={() => choose(i)}
          >
            {t.name}
          </button>
        ))}
        <span
          ref={bar}
          aria-hidden="true"
          className="absolute z-10 bottom-0 left-0 h-[3px] w-[100px] origin-left bg-ink"
        />
      </div>

      <svg
        ref={svg}
        className="figure"
        viewBox="0 0 480 360"
        id={`${id}-panel`}
        role="tabpanel"
        aria-labelledby={`${id}-${selected}`}
      >
        <g aria-hidden="true">
          <path ref={mass} fill="var(--line)" />
          <path
            d={`M${X0} ${FLOOR}H${X1}`}
            stroke="var(--ink-3)"
            strokeWidth={1.5}
            strokeLinecap="round"
          />
          {ticks.map((t) => {
            const x = lerp(X0, X1, (t - x0) / (x1 - x0));
            return (
              <g key={`${name}${t}`}>
                <path d={`M${x} ${FLOOR}v6`} stroke="var(--ink-3)" strokeWidth={1.5} />
                <text x={x} y={FLOOR + 23} textAnchor="middle" style={{ fontSize: 15 }}>
                  {t}
                </text>
              </g>
            );
          })}
          <text x={456} y={FLOOR + 23} textAnchor="end" style={{ fontSize: 15 }}>
            {unit}
          </text>
          <path
            ref={reference}
            fill="none"
            stroke="var(--mute)"
            strokeWidth={4}
            strokeLinejoin="round"
          />
          <path ref={difference} fill="var(--ink)" />
          <g
            ref={(el) => {
              ends.current[0] = el;
            }}
          >
            <circle r={11} fill="var(--surface)" stroke="var(--ink-3)" strokeWidth={3} />
            <text x={-18} y={21} textAnchor="end" style={{ fontSize: 15 }}>
              Reference
            </text>
          </g>
        </g>

        <g ref={moving} className="grab drag-y" {...drag} onMouseDown={(e) => e.preventDefault()}>
          <path ref={grabLine} fill="none" stroke="transparent" strokeWidth={40} />
          <path
            ref={biosimilar}
            fill="none"
            stroke="var(--ink)"
            strokeWidth={2.5}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <g
            ref={(el) => {
              ends.current[1] = el;
              knob.current = el;
            }}
            role="slider"
            tabIndex={0}
            aria-label="Biosimilar trace"
            aria-orientation="vertical"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={0}
            onKeyDown={onKey}
          >
            <circle r={10} fill="var(--ink)" />
            <rect x={-32} y={-32} width={64} height={64} fill="transparent" />
            <text
              aria-hidden="true"
              x={-18}
              y={-11}
              textAnchor="end"
              style={{ fontSize: 15, fontWeight: 600, fill: "var(--ink)" }}
            >
              Biosimilar
            </text>
          </g>
        </g>
      </svg>
    </div>
  );
}
