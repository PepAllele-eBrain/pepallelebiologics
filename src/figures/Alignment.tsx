import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { sliderKey, svgScale, useDrag } from "../lib/drag";
import { SPRING, clamp, project, softClamp, useSpring } from "../lib/spring";

/* A slide rule for DNA. The upper strand is fixed and runs off both edges;
   the lower one rides on a rail and is compared with whatever sits above it. */
const REF = [..."GACATTGTCAGACTGCAC"]; // the first and last base bleed off the frame
const QUERY = [..."CATTGTGAGA"];
const LAST = REF.length - 2 - QUERY.length;
const START = 5;

const PITCH = 28;
const TILE = 24;
const LEFT = 16 + (PITCH - TILE) / 2;
const TILE_H = 88;
const TOP = 48;
const JOINT = 52; // clear space between the two strands
const LOWER = TOP + TILE_H + JOINT;
const RAIL = LOWER + TILE_H;
const ROW_W = QUERY.length * PITCH;

const letter = { fontSize: 19, fontWeight: 600, letterSpacing: 0 } as const;
const refX = (column: number) => LEFT + (column - 1) * PITCH;
/** 1 when a base sits exactly under its partner, 0 once it is well clear. */
const closeness = (distance: number) => {
  const t = clamp(1 - Math.abs(distance) / 0.45, 0, 1);
  return t * t * (3 - 2 * t);
};

/** The letter turns over just as the rising fill passes behind it. */
const inked = (t: number) => clamp((t - 0.12) * 6, 0, 1);

export default function Alignment() {
  const svg = useRef<SVGSVGElement>(null);
  const row = useRef<SVGGElement>(null);
  const refFill = useRef<(SVGRectElement | null)[]>([]);
  const refInk = useRef<(SVGTextElement | null)[]>([]);
  const rowFill = useRef<(SVGRectElement | null)[]>([]);
  const rowInk = useRef<(SVGTextElement | null)[]>([]);
  const bars = useRef<(SVGLineElement | null)[]>([]);
  const grabbed = useRef(START);
  const dragging = useRef(false);
  const [position, setPosition] = useState(START);
  const [count, setCount] = useState(0);

  const offset = useSpring(START, (o) => {
    row.current?.setAttribute("transform", `translate(${o * PITCH} 0)`);
    const lit = new Array<number>(REF.length).fill(0);
    const nearest = Math.round(o);
    let matched = 0;
    QUERY.forEach((base, i) => {
      const column = 1 + nearest + i;
      const t = REF[column] === base ? closeness(o - nearest) : 0;
      if (t) lit[column] = t;
      if (t > 0.5) matched++;
      rowFill.current[i]?.setAttribute("transform", `translate(0 ${LOWER}) scale(1 ${t})`);
      rowInk.current[i]?.setAttribute("opacity", String(inked(t)));
      const bar = bars.current[i];
      if (!bar) return;
      // Each bar grows up from the lower strand and lands on the upper one.
      const from = LEFT + (o + i) * PITCH + TILE / 2;
      const to = refX(column) + TILE / 2;
      bar.setAttribute("x1", String(from));
      bar.setAttribute("x2", String(from + (to - from) * t));
      bar.setAttribute("y2", String(LOWER - JOINT * t));
      bar.setAttribute("opacity", t > 0.02 ? "1" : "0");
    });
    lit.forEach((t, c) => {
      refFill.current[c]?.setAttribute(
        "transform",
        `translate(${refX(c)} ${TOP + TILE_H}) scale(1 ${-t})`,
      );
      refInk.current[c]?.setAttribute("opacity", String(inked(t)));
    });
    setPosition(clamp(nearest, 0, LAST));
    setCount(matched);
  });

  /* A press can catch the row in flight and then turn out to be a page scroll
     or a tap. Either way it still has to come to rest on a whole base. */
  const settle = useCallback(() => {
    if (dragging.current) return;
    offset.to(clamp(Math.round(offset.value), 0, LAST), {
      velocity: 0,
      config: SPRING.ui,
    });
  }, [offset]);
  useEffect(
    () => () => {
      window.removeEventListener("pointerup", settle);
      window.removeEventListener("pointercancel", settle);
    },
    [settle],
  );

  const scale = () => (svg.current ? svgScale(svg.current) : 1) * PITCH;
  const drag = useDrag({
    axis: "x",
    threshold: 4,
    onPress: () => {
      offset.stop();
      dragging.current = false;
      window.addEventListener("pointerup", settle, { once: true });
      window.addEventListener("pointercancel", settle, { once: true });
    },
    onStart: () => {
      dragging.current = true;
      grabbed.current = offset.value;
    },
    onMove: ({ dx }) =>
      offset.set(softClamp(grabbed.current + dx / scale(), 0, LAST, 0.7)),
    onEnd: ({ vx }) => {
      const velocity = vx / scale();
      const target = clamp(Math.round(offset.value + project(velocity, 0.996)), 0, LAST);
      offset.to(target, {
        velocity,
        config: Math.abs(velocity) > 6 ? SPRING.flick : SPRING.ui,
      });
    },
  });

  const onKeyDown = (event: KeyboardEvent) => {
    const next = sliderKey(event.key, clamp(Math.round(offset.target), 0, LAST), {
      min: 0,
      max: LAST,
      step: 1,
    });
    if (next === null) return;
    event.preventDefault();
    offset.to(next, { config: SPRING.ui });
  };

  return (
    <svg ref={svg} className="figure" viewBox="0 0 480 360">
      <g aria-hidden>
        <rect x={-10} y={TOP - 16} width={500} height={10} fill="var(--ink)" />
        {REF.map((base, c) => (
          <g key={c}>
            <rect
              x={refX(c)}
              y={TOP - 7}
              width={TILE}
              height={TILE_H + 7}
              fill="var(--raised)"
              stroke="var(--ink)"
              strokeWidth={1.5}
            />
            <rect
              ref={(el) => {
                refFill.current[c] = el;
              }}
              width={TILE}
              height={TILE_H + 7}
              fill="var(--ink)"
              transform={`translate(${refX(c)} ${TOP + TILE_H}) scale(1 0)`}
            />
            <text
              x={refX(c) + TILE / 2}
              y={TOP + TILE_H - 14}
              textAnchor="middle"
              style={{ ...letter, fill: "var(--ink)" }}
            >
              {base}
            </text>
            <text
              ref={(el) => {
                refInk.current[c] = el;
              }}
              x={refX(c) + TILE / 2}
              y={TOP + TILE_H - 14}
              textAnchor="middle"
              opacity={0}
              style={{ ...letter, fill: "var(--on-fill)" }}
            >
              {base}
            </text>
          </g>
        ))}
        {QUERY.map((_, i) => (
          <line
            key={i}
            ref={(el) => {
              bars.current[i] = el;
            }}
            y1={LOWER}
            y2={LOWER}
            stroke="var(--ink)"
            strokeWidth={8}
            opacity={0}
          />
        ))}
      </g>

      <g
        ref={row}
        className="grab drag-x [&:focus:not(:focus-visible)]:outline-none"
        data-drag="row"
        role="slider"
        tabIndex={0}
        aria-label="Position of the lower DNA sequence"
        aria-valuemin={1}
        aria-valuemax={LAST + 1}
        aria-valuenow={position + 1}
        aria-valuetext={`Position ${position + 1} of ${LAST + 1}, ${count} of ${QUERY.length} bases match`}
        onKeyDown={onKeyDown}
        {...drag}
      >
        <rect
          x={LEFT - 14}
          y={LOWER - 6}
          width={ROW_W + 24}
          height={TILE_H + 46}
          fill="transparent"
        />
        {QUERY.map((base, i) => {
          const x = LEFT + i * PITCH;
          return (
            <g key={i}>
              <rect
                x={x}
                y={LOWER}
                width={TILE}
                height={TILE_H + 4}
                fill="var(--raised)"
                stroke="var(--ink)"
                strokeWidth={1.5}
              />
              <g transform={`translate(${x} 0)`}>
                <rect
                  ref={(el) => {
                    rowFill.current[i] = el;
                  }}
                  width={TILE}
                  height={TILE_H + 4}
                  fill="var(--ink)"
                  transform={`translate(0 ${LOWER}) scale(1 0)`}
                />
              </g>
              <text
                x={x + TILE / 2}
                y={LOWER + 28}
                textAnchor="middle"
                style={{ ...letter, fill: "var(--ink)" }}
              >
                {base}
              </text>
              <text
                ref={(el) => {
                  rowInk.current[i] = el;
                }}
                x={x + TILE / 2}
                y={LOWER + 28}
                textAnchor="middle"
                opacity={0}
                style={{ ...letter, fill: "var(--on-fill)" }}
              >
                {base}
              </text>
            </g>
          );
        })}
        <rect
          x={LEFT - 10}
          y={RAIL + 3}
          width={ROW_W + 16}
          height={26}
          rx={13}
          fill="var(--ink)"
        />
        {[-10, 0, 10].map((x) => (
          <line
            key={x}
            x1={LEFT + ROW_W / 2 - 2 + x}
            x2={LEFT + ROW_W / 2 - 2 + x}
            y1={RAIL + 10}
            y2={RAIL + 22}
            stroke="var(--on-fill)"
            strokeWidth={2.5}
            strokeLinecap="round"
          />
        ))}
        <text
          x={LEFT + ROW_W / 2 - 2}
          y={RAIL + 56}
          textAnchor="middle"
          style={{ fontSize: 20, fontWeight: 600, fill: "var(--ink)" }}
        >
          {`${count} of ${QUERY.length} match`}
        </text>
      </g>
    </svg>
  );
}
