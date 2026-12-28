import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { svgPoint, svgScale, useDrag, type DragInfo } from "../lib/drag";
import {
  SPRING,
  clamp,
  onFrame,
  prefersReducedMotion,
  project,
  rubberband,
  softClamp,
  useSpring,
  type SpringConfig,
} from "../lib/spring";

/* A double-stranded ring cut open with staggered ends, and the gene that fits
   them. Angles are degrees, clockwise, with 0 pointing right. The outer strand
   runs 5' to 3' clockwise, so each cut leaves a 5' overhang: the inner strand
   reaches further on one side of the gap, the outer strand on the other. */
const R = 126;
const STRAND = 10; // each strand sits this far either side of R
const BAND = 17; // half the thickness of a gene
const GAP = 32; // half the gap
const STAGGER = 5; // half the overhang
const CY = 180;
const CX_OPEN = 192;
const CX_CLOSED = 240;
const HOME = 108; // how far the loose gene waits from its seat
const STEP = 15;

const rad = (degrees: number) => (degrees * Math.PI) / 180;
const at = (r: number, degrees: number) =>
  `${(r * Math.cos(rad(degrees))).toFixed(2)} ${(r * Math.sin(rad(degrees))).toFixed(2)}`;
const arc = (r: number, from: number, to: number) =>
  `M${at(r, from)} A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${at(r, to)}`;
const turnOf = (degrees: number) => 360 * Math.round(degrees / 360);

const OUTER = arc(R + STRAND, GAP - STAGGER, 360 - GAP - STAGGER);
const INNER = arc(R - STRAND, GAP + STAGGER, 360 - GAP + STAGGER);
const RUNGS = Array.from({ length: 90 }, (_, i) => i * 4).filter(
  (a) => a > GAP + STAGGER && a < 360 - GAP - STAGGER,
);
// Unpaired bases on the two overhangs.
const HALF_RUNGS = [
  { angle: 32, r: R + STRAND },
  { angle: 36, r: R + STRAND },
  { angle: 324, r: R - STRAND },
  { angle: 328, r: R - STRAND },
];
const GENE = `M${at(R + BAND, -GAP - STAGGER)} A${R + BAND} ${R + BAND} 0 0 1 ${at(R + BAND, GAP - STAGGER)}
  L${at(R, GAP - STAGGER)} A${R} ${R} 0 0 1 ${at(R, GAP + STAGGER)} L${at(R - BAND, GAP + STAGGER)}
  A${R - BAND} ${R - BAND} 0 0 0 ${at(R - BAND, -GAP + STAGGER)} L${at(R, -GAP + STAGGER)}
  A${R} ${R} 0 0 0 ${at(R, -GAP - STAGGER)} Z`;
const LETTERING = arc(R - 6.5, -GAP + STAGGER, GAP);
/** Another gene already carried by the vector, drawn with its reading direction. */
const CARRIED = `M${at(R + BAND, 118)} A${R + BAND} ${R + BAND} 0 0 1 ${at(R + BAND, 166)}
  L${at(R, 176)} L${at(R - BAND, 166)} A${R - BAND} ${R - BAND} 0 0 0 ${at(R - BAND, 118)} Z`;

export default function Plasmid() {
  const arcId = useId();
  const svg = useRef<SVGSVGElement>(null);
  const ring = useRef<SVGGElement>(null);
  const strands = useRef<SVGGElement>(null);
  const gene = useRef<SVGGElement>(null);
  const label = useRef<SVGGElement>(null);
  /** Where the gene is headed: into the ring, or back out beside it. */
  const seated = useRef(false);
  const mode = useRef<"idle" | "pull" | "spin" | "done">("idle");
  const press = useRef({ x: 0, y: 0, moving: false });
  const grabbed = useRef({ x: 0, y: 0 });
  /** Where the hand is, before the edges of the figure push back. */
  const reached = useRef({ x: 0, y: 0 });
  const lastAngle = useRef(0);
  const swing = useRef(0);
  const coast = useRef<(() => void) | null>(null);
  const [closed, setClosed] = useState(false);
  const [rotation, setRotation] = useState(0);

  /* The gene is stored as its distance from its seat, so wherever the ring has
     turned to, zero always means a perfect fit. */
  const paint = () => {
    const c = centre.value;
    const t = turn.value;
    ring.current?.setAttribute(
      "transform",
      `translate(${c} ${CY}) rotate(${t + give.value})`,
    );
    gene.current?.setAttribute(
      "transform",
      `translate(${c + x.value} ${CY + y.value}) rotate(${t})`,
    );
    // The strands gain weight as the last gap closes.
    const gap = Math.hypot(x.value, y.value);
    strands.current?.setAttribute("stroke-width", String(4 + 3.5 * clamp(1 - gap / 40, 0, 1)));
    label.current?.setAttribute("transform", `translate(${c} ${CY})`);
    setClosed(gap < 2.5);
    setRotation(((Math.round(t / STEP) * STEP) % 360 + 360) % 360);
  };
  const centre = useSpring(CX_OPEN, paint, SPRING.move);
  const turn = useSpring(0, paint);
  const give = useSpring(0, paint);
  const x = useSpring(HOME, paint);
  const y = useSpring(0, paint);

  const stopCoast = useCallback(() => {
    coast.current?.();
    coast.current = null;
  }, []);

  const send = useCallback(
    (seat: boolean, vx = 0, vy = 0, config: SpringConfig = SPRING.move) => {
      stopCoast();
      seated.current = seat;
      x.to(seat ? 0 : HOME, { velocity: vx, config });
      y.to(0, { velocity: vy, config });
      if (!seat) turn.to(turnOf(turn.value), { velocity: 0, config: SPRING.move });
      centre.to(seat ? CX_CLOSED : CX_OPEN, { velocity: 0, config: SPRING.move });
    },
    [centre, stopCoast, turn, x, y],
  );

  /* A press that caught the gene but never became a drag lets it carry on. */
  const settle = useCallback(() => {
    if (mode.current === "idle") send(seated.current);
  }, [send]);
  useEffect(
    () => () => {
      stopCoast();
      window.removeEventListener("pointerup", settle);
      window.removeEventListener("pointercancel", settle);
    },
    [settle, stopCoast],
  );

  /* Spinning. */
  const pointerAngle = (info: DragInfo) => {
    if (!svg.current) return { angle: 0, dx: 1, dy: 0 };
    const p = svgPoint(svg.current, info.x, info.y);
    const dx = p.x - centre.value;
    const dy = p.y - CY;
    return { angle: (Math.atan2(dy, dx) * 180) / Math.PI, dx, dy };
  };
  const spinStart = (info: DragInfo) => {
    mode.current = "spin";
    swing.current = 0;
    lastAngle.current = pointerAngle(info).angle;
  };
  const spinMove = (info: DragInfo) => {
    const { angle } = pointerAngle(info);
    let delta = angle - lastAngle.current;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    lastAngle.current = angle;
    if (seated.current) {
      turn.set(turn.value + delta);
    } else {
      // An open ring only gives a little.
      swing.current += delta;
      give.set(rubberband(swing.current, 26));
    }
  };
  const spinEnd = (info: DragInfo) => {
    mode.current = "done";
    if (!seated.current) {
      give.to(0, {
        config: Math.hypot(info.vx, info.vy) > 300 ? SPRING.flick : SPRING.ui,
      });
      return;
    }
    const { dx, dy } = pointerAngle(info);
    const scale = svg.current ? svgScale(svg.current) : 1;
    const reach = Math.max(dx * dx + dy * dy, 40 * 40);
    const omega = ((dx * info.vy - dy * info.vx) / scale / reach) * (180 / Math.PI);
    let speed = clamp(omega, -1400, 1400);
    if (Math.abs(speed) < 8 || prefersReducedMotion()) return;
    stopCoast();
    coast.current = onFrame((dt) => {
      turn.set(turn.value + speed * dt);
      speed *= Math.exp(-1.6 * dt);
      if (Math.abs(speed) < 3) stopCoast();
    });
  };

  const onRingPress = () => {
    mode.current = "idle";
    stopCoast();
    if (seated.current) turn.stop();
    give.stop();
  };
  const ringDrag = useDrag({
    threshold: 4,
    onPress: onRingPress,
    onStart: spinStart,
    onMove: spinMove,
    onEnd: spinEnd,
    onTap: () => {
      if (!seated.current) give.to(0, { velocity: 0, config: SPRING.ui });
    },
  });

  const geneDrag = useDrag({
    threshold: 4,
    onPress: (info) => {
      mode.current = "idle";
      press.current = {
        x: info.x,
        y: info.y,
        moving: x.moving || y.moving || coast.current !== null,
      };
      stopCoast();
      for (const spring of [x, y, turn, centre]) spring.stop();
      window.addEventListener("pointerup", settle, { once: true });
      window.addEventListener("pointercancel", settle, { once: true });
    },
    onStart: (info) => {
      // On a finished ring, along the ring spins it and across it pulls out.
      if (seated.current && Math.hypot(x.value, y.value) < 2.5) {
        const { dx, dy } = pointerAngle(info);
        const mx = info.x - press.current.x;
        const my = info.y - press.current.y;
        if (Math.abs(mx * dy - my * dx) > Math.abs(mx * dx + my * dy)) {
          centre.to(CX_CLOSED);
          spinStart(info);
          return;
        }
      }
      mode.current = "pull";
      grabbed.current = { x: x.value, y: y.value };
      reached.current = grabbed.current;
    },
    onMove: (info) => {
      if (mode.current === "spin") return spinMove(info);
      const scale = svg.current ? svgScale(svg.current) : 1;
      const seatX = centre.value + R * Math.cos(rad(turn.value));
      const seatY = CY + R * Math.sin(rad(turn.value));
      reached.current = {
        x: grabbed.current.x + info.dx / scale,
        y: grabbed.current.y + info.dy / scale,
      };
      x.set(softClamp(seatX + reached.current.x, 36, 444, 40) - seatX);
      y.set(softClamp(seatY + reached.current.y, 36, 324, 40) - seatY);
    },
    onEnd: (info) => {
      if (mode.current === "spin") return spinEnd(info);
      mode.current = "done";
      const scale = svg.current ? svgScale(svg.current) : 1;
      const vx = info.vx / scale;
      const vy = info.vy / scale;
      const from = reached.current;
      const throwX = project(vx, 0.996);
      const throwY = project(vy, 0.996);
      // Closest the throw comes to the gap, so a hard flick through it counts.
      const length = throwX * throwX + throwY * throwY;
      const along = length
        ? clamp(-(from.x * throwX + from.y * throwY) / length, 0, 1)
        : 0;
      const passes = Math.hypot(from.x + throwX * along, from.y + throwY * along);
      const lands = Math.hypot(from.x + throwX, from.y + throwY);
      const seat = lands < 56 || (Math.hypot(from.x, from.y) > 56 && passes < 44);
      send(seat, vx, vy, Math.hypot(vx, vy) > 220 ? SPRING.flick : SPRING.ui);
    },
    onTap: () => {
      if (!press.current.moving) seated.current = !seated.current;
    },
  });

  const rotateKey = (event: KeyboardEvent) => {
    const by =
      event.key === "ArrowRight" || event.key === "ArrowUp"
        ? STEP
        : event.key === "ArrowLeft" || event.key === "ArrowDown"
          ? -STEP
          : 0;
    if (!by && event.key !== "Home") return;
    event.preventDefault();
    if (!seated.current) return;
    stopCoast();
    turn.to(by ? Math.round(turn.target / STEP) * STEP + by : turnOf(turn.value), {
      config: SPRING.ui,
    });
  };
  const geneKey = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return rotateKey(event);
    event.preventDefault();
    if (!event.repeat) send(!seated.current);
  };

  return (
    <svg ref={svg} className="figure" viewBox="0 0 480 360">
      <defs>
        <path id={arcId} d={LETTERING} />
      </defs>
      <g
        ref={ring}
        className={`group grab outline-none focus-visible:outline-none ${closed ? "drag-both" : "drag-x"}`}
        data-drag="ring"
        role="slider"
        tabIndex={0}
        aria-label="Rotation of the plasmid"
        aria-disabled={!closed}
        aria-valuemin={0}
        aria-valuemax={360 - STEP}
        aria-valuenow={rotation}
        aria-valuetext={
          closed ? `${rotation} degrees` : "Open, insert the gene before turning it"
        }
        onKeyDown={rotateKey}
        {...ringDrag}
      >
        <circle r={R} fill="none" stroke="transparent" strokeWidth={66} pointerEvents="stroke" />
        <circle
          className="opacity-0 group-focus-visible:opacity-100"
          r={R + 27}
          fill="none"
          stroke="var(--ink)"
          strokeWidth={2}
        />
        <path
          d={arc(R, -GAP + STAGGER + 5, GAP - STAGGER - 5)}
          fill="none"
          stroke="var(--mute)"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeDasharray="1 9"
        />
        {RUNGS.map((a) => (
          <path
            key={a}
            d={`M${at(R - STRAND, a)} L${at(R + STRAND, a)}`}
            stroke="var(--ink)"
            strokeWidth={1.5}
          />
        ))}
        {HALF_RUNGS.map(({ angle, r }) => (
          <path
            key={angle}
            d={`M${at(r, angle)} L${at(R, angle)}`}
            stroke="var(--ink)"
            strokeWidth={1.5}
          />
        ))}
        <g ref={strands} fill="none" stroke="var(--ink)">
          <path d={OUTER} />
          <path d={INNER} />
        </g>
        <path
          d={CARRIED}
          fill="var(--raised)"
          stroke="var(--ink)"
          strokeWidth={2.75}
          strokeLinejoin="round"
        />
        <g transform={`translate(${at(R, 238)})`}>
          <circle r={BAND - 1} fill="var(--raised)" stroke="var(--ink)" strokeWidth={2.75} />
          <circle r={5.5} fill="var(--ink)" />
        </g>
      </g>

      <g ref={label} aria-hidden pointerEvents="none">
        {(closed ? ["Recombinant", "plasmid"] : ["Open", "vector"]).map((line, i) => (
          <text
            key={i}
            y={-5 + i * 25}
            textAnchor="middle"
            style={{
              fontSize: 21,
              fontWeight: 600,
              letterSpacing: "-0.01em",
              fill: "var(--ink)",
            }}
          >
            {line}
          </text>
        ))}
      </g>

      <g
        ref={gene}
        className="group grab drag-both outline-none focus-visible:outline-none"
        data-drag="gene"
        role="button"
        tabIndex={0}
        aria-label={closed ? "Remove the gene from the plasmid" : "Insert the gene into the gap"}
        onKeyDown={geneKey}
        onClick={(event: MouseEvent) => {
          // Assistive technology clicks without a pointer press.
          if (event.detail === 0) send(!seated.current);
        }}
        {...geneDrag}
      >
        <path d={GENE} fill="transparent" stroke="transparent" strokeWidth={30} pointerEvents="all" />
        <g className="opacity-0 group-focus-visible:opacity-100" strokeLinejoin="round">
          <path d={GENE} fill="none" stroke="var(--ink)" strokeWidth={14} />
          <path d={GENE} fill="none" stroke="var(--surface)" strokeWidth={9} />
        </g>
        <path d={GENE} fill="var(--ink)" />
        <text style={{ fontSize: 19, fontWeight: 600, fill: "var(--on-fill)" }}>
          <textPath href={`#${arcId}`} startOffset="50%" textAnchor="middle">
            Gene
          </textPath>
        </text>
      </g>
    </svg>
  );
}
