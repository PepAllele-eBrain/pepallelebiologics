import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { sliderKey, svgScale, useDrag } from "../lib/drag";
import { COMPLEMENT, type Base } from "../lib/genetics";
import { SPRING, clamp, lerp, project, softClamp, useSpring } from "../lib/spring";

/* Upper strand: non-target, 5' to 3' from left to right. Lower strand: target.
   The guide is shortened to eight bases. It reads the same as the upper strand
   (U for T), so it pairs with the lower one. */
const DNA = [..."CAGCTTGACGACTAGGTTGGACATCTG"] as Base[];
const GUIDE = [..."GACUAGGU"];
const LEAD = 3; // bases waiting off the left edge
const MIN = 2;
const MAX = 7;
const START = 2;
const SITE = 6;
const PAM = GUIDE.length; // N, G, G sit straight after the guide's 3' end
const CUT = SITE + LEAD + PAM - 3; // blunt, three bases before the PAM

const PITCH = 24;
const TOP = 84; // the channel the DNA runs through
const FLOOR = 200;
const UP = { line: 105, base: 126 };
const LOW = { line: 185, base: 164 };
const LIFT = 11; // how far the displaced strand moves away
const TURNED = { line: 149, base: 171 }; // target strand facing the guide
const PLATE = 252 + 24;

const UPPER_LOBE =
  "M-16 78 C-16 40 18 24 74 24 C122 24 134 42 168 44 C196 46 208 38 236 38 C266 38 280 54 280 78 Q280 84 274 84 L-10 84 Q-16 84 -16 78 Z";
const LOWER_LOBE =
  "M-16 206 Q-16 200 -10 200 L274 200 Q280 200 280 206 C280 252 254 275 208 275 C160 275 152 263 112 263 C84 264 70 268 44 266 C4 262 -16 240 -16 206 Z";
const HAIRPIN = "M4 238 H198 C212 238 212 250 206 254 C196 262 206 272 218 268 C230 264 228 254 220 250 C214 246 216 238 226 238 H250";

const letter = { fontSize: 18, fontWeight: 600, letterSpacing: 0 } as const;
const columnX = (k: number) => (k - LEAD) * PITCH + PITCH / 2;
const inSite = (k: number) => k >= SITE + LEAD && k < SITE + LEAD + PAM;
const pairs = (guide: string, k: number) =>
  DNA[k] !== undefined && DNA[k].replace("T", "U") === guide;
const isPam = (k: number) => DNA[k + 1] === "G" && DNA[k + 2] === "G";

const closeness = (distance: number) => {
  const t = clamp(1 - Math.abs(distance) / 0.45, 0, 1);
  return t * t * (3 - 2 * t);
};

/** Tiles turn solid early, so letters are never grey on grey for long. */
const tileOpacity = (t: number) => String(clamp((t - 0.1) * 3, 0, 1));

/** The base under a point of the figure, allowing for the two cut halves. */
function baseUnder(column: number, apart: number) {
  const left = Math.round(column + LEAD + apart);
  const right = Math.round(column + LEAD - apart);
  if (left < CUT) return { k: left, off: column + LEAD + apart - left };
  if (right >= CUT) return { k: right, off: column + LEAD - apart - right };
  return { k: -1, off: 1 };
}

/** A backbone as one smooth line through the height of every base. */
function strand(from: number, to: number, height: (k: number) => number) {
  let d = `M${columnX(from) - PITCH / 2} ${height(from)}`;
  for (let k = from; k <= to; k++) {
    const x = columnX(k);
    const y = height(k);
    d += `H${x + 3}`;
    if (k < to) d += `C${x + 13} ${y} ${x + 11} ${height(k + 1)} ${x + 21} ${height(k + 1)}`;
    else d += `H${x + PITCH / 2}`;
  }
  return d;
}

const HALVES = [
  { from: 0, to: CUT - 1 },
  { from: CUT, to: DNA.length - 1 },
];

export default function Crispr() {
  const svg = useRef<SVGSVGElement>(null);
  const cas = useRef<SVGGElement>(null);
  const plate = useRef<SVGRectElement>(null);
  const halves = useRef<(SVGGElement | null)[]>([]);
  const upLines = useRef<(SVGPathElement | null)[]>([]);
  const lowLines = useRef<(SVGPathElement | null)[]>([]);
  const upBases = useRef<(SVGGElement | null)[]>([]);
  const upTiles = useRef<(SVGGElement | null)[]>([]);
  const lowBases = useRef<(SVGGElement | null)[]>([]);
  const lowTiles = useRef<(SVGGElement | null)[]>([]);
  const rungs = useRef<(SVGLineElement | null)[]>([]);
  const guideTiles = useRef<(SVGGElement | null)[]>([]);
  const bars = useRef<(SVGLineElement | null)[]>([]);
  const pegs = useRef<(SVGLineElement | null)[]>([]);
  const pamLabel = useRef<SVGTextElement>(null);
  const blades = useRef<(SVGPathElement | null)[]>([]);
  const grabbed = useRef(START);
  const dragging = useRef(false);

  const [position, setPosition] = useState(START);
  const [found, setFound] = useState(false);
  const [cut, setCut] = useState(false);

  const paint = () => {
    const p = place.value;
    const c = apart.value;
    const here = closeness((p - SITE) / 1.6);
    const m = open.value * here * clamp(1 - c, 0, 1);
    const reach = clamp(c, 0, 1) * here;

    const x = p * PITCH;
    cas.current?.setAttribute("transform", `translate(${x} 0)`);
    plate.current?.setAttribute("transform", `translate(${x} 0)`);

    HALVES.forEach(({ from, to }, h) => {
      halves.current[h]?.setAttribute("transform", `translate(${(h ? 1 : -1) * c * PITCH} 0)`);
      upLines.current[h]?.setAttribute(
        "d",
        strand(from, to, (k) => UP.line - (inSite(k) ? LIFT * m : 0)),
      );
      lowLines.current[h]?.setAttribute(
        "d",
        strand(from, to, (k) => (inSite(k) ? lerp(LOW.line, TURNED.line, m) : LOW.line)),
      );
    });

    const low = new Array<number>(DNA.length).fill(0);
    const up = new Array<number>(DNA.length).fill(0);
    GUIDE.forEach((base, i) => {
      const { k, off } = baseUnder(p + i, c);
      const t = pairs(base, k) ? closeness(off) * (1 - reach) : 0;
      if (t) low[k] = t;
      guideTiles.current[i]?.setAttribute("opacity", tileOpacity(t));
      const bar = bars.current[i];
      bar?.setAttribute("y2", String(FLOOR + 6 - t * (16 + 9 * m)));
      bar?.setAttribute("opacity", t > 0.05 ? "1" : "0");
    });

    const first = baseUnder(p + PAM, c);
    const last = baseUnder(p + PAM + 2, c);
    const pam =
      first.k >= 0 && last.k === first.k + 2 && isPam(first.k) ? closeness(first.off) * (1 - reach) : 0;
    if (pam) up[first.k + 1] = up[first.k + 2] = pam;
    pegs.current.forEach((peg) => {
      peg?.setAttribute("y2", String(TOP - 4 + pam * 30));
      peg?.setAttribute("opacity", pam > 0.05 ? "1" : "0");
    });
    pamLabel.current?.setAttribute("opacity", String(pam));

    for (let k = 0; k < DNA.length; k++) {
      const turn = inSite(k) ? m : 0;
      const bx = columnX(k);
      upBases.current[k]?.setAttribute("transform", `translate(${bx} ${UP.base - LIFT * turn})`);
      lowBases.current[k]?.setAttribute(
        "transform",
        `translate(${bx} ${lerp(LOW.base, TURNED.base, turn)})`,
      );
      upTiles.current[k]?.setAttribute("opacity", tileOpacity(up[k]));
      lowTiles.current[k]?.setAttribute("opacity", tileOpacity(low[k]));
      rungs.current[k]?.setAttribute("opacity", String(clamp(1 - turn * 2, 0, 1)));
    }

    // The two nuclease domains reach in from either side and meet at the cut.
    const bx = (CUT - LEAD - SITE) * PITCH;
    const upper = lerp(TOP + 7, 146, reach);
    const lower = lerp(FLOOR - 7, 146, reach);
    blades.current[0]?.setAttribute("d", `M${bx - 8} ${TOP - 2} L${bx} ${upper} L${bx + 8} ${TOP - 2} Z`);
    blades.current[1]?.setAttribute("d", `M${bx - 8} ${FLOOR + 2} L${bx} ${lower} L${bx + 8} ${FLOOR + 2} Z`);
  };

  const place = useSpring(START, (p) => {
    paint();
    setPosition(clamp(Math.round(p), MIN, MAX));
    const settled = place.target === SITE && Math.abs(p - SITE) < 0.03;
    if (settled && open.target !== 1) {
      open.to(1, { config: SPRING.move });
      setFound(true);
    } else if (Math.abs(p - SITE) > 0.4 && open.target !== 0) {
      open.to(0);
      setFound(false);
    }
  });
  const open = useSpring(0, paint);
  const apart = useSpring(0, paint);

  const settle = useCallback(() => {
    if (dragging.current) return;
    place.to(clamp(Math.round(place.value), MIN, MAX), {
      velocity: 0,
      config: SPRING.ui,
    });
  }, [place]);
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
      place.stop();
      dragging.current = false;
      window.addEventListener("pointerup", settle, { once: true });
      window.addEventListener("pointercancel", settle, { once: true });
    },
    onStart: () => {
      dragging.current = true;
      grabbed.current = place.value;
    },
    onMove: ({ dx }) =>
      place.set(softClamp(grabbed.current + dx / scale(), MIN, MAX, 0.7)),
    onEnd: ({ vx }) => {
      const velocity = vx / scale();
      const landing = place.value + project(velocity, 0.996);
      // The true site pulls from further away than an ordinary position.
      const target =
        !cut && Math.abs(landing - SITE) < 1.4
          ? SITE
          : clamp(Math.round(landing), MIN, MAX);
      place.to(target, {
        velocity,
        config: Math.abs(velocity) > 6 ? SPRING.flick : SPRING.ui,
      });
    },
  });

  const onKeyDown = (event: KeyboardEvent) => {
    const next = sliderKey(event.key, clamp(Math.round(place.target), MIN, MAX), {
      min: MIN,
      max: MAX,
      step: 1,
    });
    if (next === null) return;
    event.preventDefault();
    place.to(next, { config: SPRING.ui });
  };

  const toggleCut = () => {
    apart.to(cut ? 0 : 1, { config: SPRING.move });
    setCut(!cut);
  };

  // Stays focusable when unavailable, so keyboard focus is never dropped.
  const ready = cut || found;
  const pairing = GUIDE.filter((base, i) => pairs(base, position + LEAD + i)).length;
  const status = cut
    ? "DNA cut on both strands, three bases before the PAM"
    : position === SITE
      ? "Target found, 8 of 8 guide bases pair next to a PAM"
      : `${pairing} of ${GUIDE.length} guide bases pair, ${
          isPam(position + LEAD + PAM) ? "next to a PAM" : "no PAM here"
        }`;

  return (
    <div className="relative h-full w-full">
      <svg ref={svg} className="figure" viewBox="0 0 480 360">
        <g aria-hidden>
          <rect ref={plate} x={-12} y={TOP - 10} width={PLATE + 12} height={FLOOR - TOP + 20} fill="var(--line)" />
          {HALVES.map(({ from, to }, h) => (
            <g
              key={h}
              ref={(el) => {
                halves.current[h] = el;
              }}
            >
              {DNA.slice(from, to + 1).map((_, i) => (
                <line
                  key={i}
                  ref={(el) => {
                    rungs.current[from + i] = el;
                  }}
                  x1={columnX(from + i)}
                  x2={columnX(from + i)}
                  y1={138}
                  y2={151}
                  stroke="var(--ink)"
                  strokeWidth={1.5}
                  strokeLinecap="round"
                />
              ))}
              {[upLines, lowLines].map((lines, s) => (
                <path
                  key={s}
                  ref={(el) => {
                    lines.current[h] = el;
                  }}
                  fill="none"
                  stroke="var(--ink)"
                  strokeWidth={4}
                  strokeLinejoin="round"
                />
              ))}
              {DNA.slice(from, to + 1).map((base, i) => (
                <g key={i}>
                  <g
                    ref={(el) => {
                      upBases.current[from + i] = el;
                    }}
                  >
                    <Letter base={base} tile={(el) => (upTiles.current[from + i] = el)} />
                  </g>
                  <g
                    ref={(el) => {
                      lowBases.current[from + i] = el;
                    }}
                  >
                    <Letter
                      base={COMPLEMENT[base]}
                      tile={(el) => (lowTiles.current[from + i] = el)}
                    />
                  </g>
                </g>
              ))}
            </g>
          ))}
        </g>

        <g
          ref={cas}
          className="grab drag-x [&:focus:not(:focus-visible)]:outline-none"
          data-drag="cas9"
          role="slider"
          tabIndex={0}
          aria-label="Position of Cas9 along the DNA"
          aria-valuemin={1}
          aria-valuemax={MAX - MIN + 1}
          aria-valuenow={position - MIN + 1}
          aria-valuetext={status}
          onKeyDown={onKeyDown}
          {...drag}
        >
          <rect x={-16} y={24} width={296} height={256} fill="transparent" />
          <path d={UPPER_LOBE} fill="var(--ink)" />
          <path d={LOWER_LOBE} fill="var(--ink)" />
          {[0, 1].map((i) => (
            <path
              key={i}
              ref={(el) => {
                blades.current[i] = el;
              }}
              fill="var(--ink)"
            />
          ))}
          {[1, 2].map((i) => (
            <line
              key={i}
              ref={(el) => {
                pegs.current[i] = el;
              }}
              x1={(PAM + i) * PITCH + PITCH / 2}
              x2={(PAM + i) * PITCH + PITCH / 2}
              y1={TOP - 4}
              y2={TOP - 4}
              stroke="var(--ink)"
              strokeWidth={7}
              opacity={0}
            />
          ))}
          <text x={12} y={67} style={{ fontSize: 22, fontWeight: 600, fill: "var(--on-fill)" }}>
            Cas9
          </text>
          <text
            ref={pamLabel}
            x={(PAM + 1.5) * PITCH}
            y={69}
            textAnchor="middle"
            opacity={0}
            style={{ fontSize: 17, fontWeight: 600, fill: "var(--on-fill)" }}
          >
            PAM
          </text>
          <text x={36} y={257} style={{ fontSize: 15, fontWeight: 500, fill: "var(--on-fill)" }}>
            Guide RNA
          </text>
          <path
            d={HAIRPIN}
            fill="none"
            stroke="var(--on-fill)"
            strokeWidth={2.5}
            strokeLinecap="round"
          />
          {GUIDE.map((base, i) => (
            <g key={i}>
              <line
                ref={(el) => {
                  bars.current[i] = el;
                }}
                x1={i * PITCH + PITCH / 2}
                x2={i * PITCH + PITCH / 2}
                y1={FLOOR + 6}
                y2={FLOOR + 6}
                stroke="var(--ink)"
                strokeWidth={7}
                opacity={0}
              />
              <g transform={`translate(${i * PITCH + PITCH / 2} 219)`}>
                <Letter base={base} inverse tile={(el) => (guideTiles.current[i] = el)} />
              </g>
            </g>
          ))}
        </g>
      </svg>
      <div className="absolute inset-x-0 top-[89%] flex -translate-y-1/2 justify-center">
        <button
          type="button"
          className="btn min-w-28 aria-disabled:pointer-events-none aria-disabled:opacity-35"
          aria-disabled={!ready}
          onClick={ready ? toggleCut : undefined}
        >
          {cut ? "Repair" : "Cut"}
        </button>
      </div>
    </div>
  );
}

/** A base, plus the solid tile that covers it while it is paired. */
function Letter({
  base,
  inverse = false,
  tile,
}: {
  base: string;
  inverse?: boolean;
  tile: (el: SVGGElement | null) => void;
}) {
  const ink = inverse ? "var(--on-fill)" : "var(--ink)";
  const ground = inverse ? "var(--ink)" : "var(--on-fill)";
  return (
    <>
      <text y={6.5} textAnchor="middle" style={{ ...letter, fill: ink }}>
        {base}
      </text>
      <g ref={(el) => tile(el)} opacity={0}>
        <rect x={-10.5} y={-11.5} width={21} height={23} rx={3} fill={ink} />
        <text y={6.5} textAnchor="middle" style={{ ...letter, fill: ground }}>
          {base}
        </text>
      </g>
    </>
  );
}
