import { useEffect, useRef, type KeyboardEvent } from "react";
import { sliderKey, svgPoint, svgScale, useDrag } from "../../lib/drag";
import { useMediaQuery } from "../../lib/hooks";
import { SPRING, clamp, project, softClamp, useSpring } from "../../lib/spring";
import { focusQuietly, onLetGo } from "./grab";
import { PIECES, ribbon } from "./ribbonData";

const REST = 0;

type Frame = {
  width: number;
  height: number;
  /** Room for the ribbon, and its centre. */
  w: number;
  h: number;
  cy: number;
  /** The slider. */
  x0: number;
  x1: number;
  y: number;
};

const WIDE: Frame = { width: 672, height: 480, w: 560, h: 290, cy: 190, x0: 76, x1: 596, y: 408 };
const COMPACT: Frame = { width: 360, height: 420, w: 316, h: 236, cy: 156, x0: 44, x1: 316, y: 344 };

/* Ruled marks that thin out from dense to spare. */
const MARKS = (() => {
  const marks: number[] = [];
  let at = 0;
  let gap = 0.011;
  while (at <= 1) {
    marks.push(at);
    at += gap;
    gap *= 1.115;
  }
  return marks;
})();

const describe = (k: number) =>
  k < 0.08
    ? "Dense folded protein"
    : k < 0.45
      ? "Fold opening"
      : k < 0.92
        ? "Nearly clear"
        : "One clear helix";

function Scene({ frame }: { frame: Frame }) {
  const svg = useRef<SVGSVGElement>(null);
  const layer = useRef<SVGGElement>(null);
  const knob = useRef<SVGGElement>(null);
  const body = useRef<SVGGElement>(null);
  const line = useRef<SVGLineElement>(null);
  const grabbed = useRef(0);
  const { x0, x1, y } = frame;
  const span = x1 - x0;

  const k = useSpring(REST, (value) => {
    const nodes = layer.current!.children;
    if (!knob.current || !line.current) return;
    ribbon(value, frame.w, frame.h).forEach((piece, i) => {
      const edges = nodes[i * 2] as SVGPathElement;
      const fill = nodes[i * 2 + 1] as SVGPathElement;
      const tone = piece.outer ? "var(--ink)" : "var(--mute)";
      fill.setAttribute("d", piece.fill);
      if (fill.style.fill !== tone) {
        fill.style.fill = tone;
        fill.style.stroke = tone;
      }
      edges.setAttribute("d", piece.edges);
      fill.setAttribute("stroke-width", piece.cord.toFixed(1));
      edges.setAttribute("stroke-width", (piece.cord + 5).toFixed(1));
    });
    const x = x0 + value * span;
    knob.current!.setAttribute("transform", `translate(${x.toFixed(2)} ${y})`);
    line.current!.setAttribute("x2", x.toFixed(2));
    const c = clamp(value, 0, 1);
    knob.current!.setAttribute("aria-valuenow", String(Math.round(c * 100)));
    knob.current!.setAttribute("aria-valuetext", describe(c));
  });
  const size = useSpring(
    1,
    (v) => body.current?.setAttribute("transform", `scale(${v.toFixed(4)})`),
    { damping: 1, response: 0.2 },
  );

  // A new frame size needs a redraw at the current value.
  useEffect(() => {
    k.onChange(k.value);
  }, [frame, k]);

  const drag = useDrag({
    axis: "x",
    threshold: 4,
    onPress: () => {
      k.stop();
      size.to(1.12);
      onLetGo(() => size.to(1));
    },
    onStart: () => {
      grabbed.current = k.value;
    },
    onMove: ({ dx }) => {
      const units = dx / svgScale(svg.current!) / span;
      k.set(softClamp(grabbed.current + units, 0, 1, 0.3));
    },
    onEnd: ({ vx }) => {
      const v = vx / svgScale(svg.current!) / span;
      let target = clamp(k.value + project(v, 0.997), 0, 1);
      if (target < 0.05) target = 0;
      if (target > 0.95) target = 1;
      k.to(target, {
        velocity: v,
        config: Math.abs(v) > 1 ? { ...SPRING.flick, response: 0.55 } : SPRING.ui,
      });
    },
    onTap: (info) => {
      const at = svgPoint(svg.current!, info.x, info.y);
      if (Math.abs(at.y - y) > 34) return;
      k.to(clamp((at.x - x0) / span, 0, 1), { config: SPRING.move });
    },
  });

  const onKeyDown = (event: KeyboardEvent) => {
    const from = k.moving ? k.target : clamp(k.value, 0, 1);
    const next = sliderKey(event.key, from, { min: 0, max: 1, step: 0.05 });
    if (next === null) return;
    event.preventDefault();
    k.to(next, { config: SPRING.ui });
  };

  return (
    <svg
      ref={svg}
      {...drag}
      onMouseDown={(event) => focusQuietly(event, knob.current)}
      data-fig="untangle"
      className="figure grab drag-x"
      viewBox={`0 0 ${frame.width} ${frame.height}`}
      role="group"
      aria-label="A dense folded protein that opens into one clear helix"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect width={frame.width} height={frame.height} fill="transparent" />
      <g
        ref={layer}
        transform={`translate(${frame.width / 2} ${frame.cy})`}
        aria-hidden="true"
      >
        {Array.from({ length: PIECES * 2 }, (_, i) =>
          i % 2 ? (
            <path key={i} />
          ) : (
            <path key={i} stroke="var(--surface)" strokeLinecap="butt" />
          ),
        )}
      </g>

      <g aria-hidden="true">
        {MARKS.map((at) => (
          <line
            key={at}
            x1={x0 + at * span}
            x2={x0 + at * span}
            y1={y - 30}
            y2={y - 22}
            stroke="var(--ink-3)"
            strokeWidth="1.5"
          />
        ))}
        <line x1={x0} x2={x1} y1={y} y2={y} stroke="var(--mute)" strokeWidth="4" />
        <line ref={line} x1={x0} x2={x0} y1={y} y2={y} stroke="var(--ink)" strokeWidth="6" />
        <text x={x0 - 18} y={y + 46} style={{ fontSize: 16 }}>
          Research
        </text>
        <text x={x1 + 18} y={y + 46} textAnchor="end" style={{ fontSize: 16 }}>
          Simplified
        </text>
      </g>

      <g
        ref={knob}
        role="slider"
        tabIndex={0}
        className="group grab"
        style={{ outline: "none" }}
        aria-label="Simplify the protein"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={0}
        onKeyDown={onKeyDown}
      >
        <circle r="34" fill="transparent" />
        <circle
          r="27"
          stroke="var(--ink)"
          strokeWidth="2"
          className="opacity-0 group-focus-visible:opacity-100"
        />
        <g ref={body}>
          <circle r="22" fill="var(--surface)" />
          <circle r="18" fill="var(--fill)" />
          <path d="M-5 -6V6M0 -6V6M5 -6V6" stroke="var(--on-fill)" strokeWidth="1.5" />
        </g>
      </g>
    </svg>
  );
}

/** Drag across to open a dense fold into a single clear helix. */
export default function Untangle() {
  const wide = useMediaQuery("(min-width: 640px)");
  return <Scene key={wide ? "wide" : "compact"} frame={wide ? WIDE : COMPACT} />;
}
