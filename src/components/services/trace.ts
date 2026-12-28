import type { Base } from "../../lib/genetics";
import { lerp } from "../../lib/spring";
import { bead } from "./bead";
import type { Stage } from "./stage";
import { ease, el, label, place, r2, ramp, scatter, set, show, zoom } from "./svg";

const FLOOR = 424;
const PEAK = 270;

/** The read draws itself above the letters it calls, under the reference. */
export function trace(root: SVGGElement, stage: Stage, id: string) {
  const { seq, product, baseX, pitch, seqWidth, cx, mark, mutant, wide, text, W } = stage;
  const camera = el(root, "g");
  const left = cx - seqWidth / 2;
  const step = pitch / 12;

  const height = (i: number) => PEAK * (0.68 + scatter(i + 3) * 0.32);
  const sigma = pitch * 0.3;
  const curve = (base: Base, letters: readonly Base[]) => {
    const own = letters.flatMap((b, i) => (b === base ? [i] : []));
    let d = `M${r2(left)} ${FLOOR}`;
    for (let x = left; x <= left + seqWidth + 0.01; x += step) {
      let v = 0;
      for (const i of own) {
        const u = (x - baseX(i)) / sigma;
        v += height(i) * Math.exp(-0.5 * u * u);
      }
      // A low, uneven baseline, as in a real read.
      v += 4 + 3 * Math.sin(x * 0.11 + base.charCodeAt(0)) ** 2;
      d += `L${r2(x)} ${r2(FLOOR - v)}`;
    }
    return `${d}L${r2(left + seqWidth)} ${FLOOR}`;
  };

  const clip = el(el(camera, "defs"), "clipPath", { id });
  const window = el(clip, "rect", { x: left - 6, y: 0, width: 0, height: 560 });
  const traces = el(camera, "g", { "clip-path": `url(#${id})` });

  if (mutant) {
    // The column under the changed base.
    el(camera, "rect", {
      x: baseX(mark) - pitch / 2,
      y: 82,
      width: pitch,
      height: FLOOR - 82,
      fill: "var(--surface)",
    });
    camera.insertBefore(camera.lastElementChild!, traces);
  }
  // One trace per base, told apart by fill and by the letter called beneath.
  const looks: [Base, string, number][] = [
    ["T", "var(--bg)", 0],
    ["C", "var(--line)", 1],
    ["G", "var(--mute)", 1],
    ["A", "var(--ink)", 1],
  ];
  for (const [base, fill, filled] of looks) {
    el(traces, "path", {
      d: curve(base, product),
      fill: filled ? fill : "none",
      "fill-opacity": 0.92,
      stroke: "var(--ink)",
      "stroke-width": 2.5,
      "stroke-linejoin": "round",
    });
  }
  el(camera, "path", {
    d: `M${left} ${FLOOR}H${left + seqWidth}`,
    stroke: "var(--ink)",
    "stroke-width": 2.5,
  });

  /* Reference above, read below, on the columns the sequence started on. */
  const row = (y: number, letters: readonly Base[], solid: boolean) => {
    const g = el(camera, "g");
    el(g, "rect", {
      x: left,
      y: y - 22,
      width: seqWidth,
      height: 44,
      fill: solid ? "var(--ink)" : "var(--bg)",
      stroke: solid ? "none" : "var(--ink-3)",
      "stroke-width": 1.5,
      rx: 4,
    });
    const nodes = letters.map((b, i) =>
      label(g, baseX(i), y + 8, b, {
        size: wide ? 23 : 21,
        weight: 600,
        fill: solid ? "var(--on-fill)" : "var(--ink)",
      }),
    );
    return { g, nodes };
  };
  const reference = row(60, seq, false);
  const read = row(470, product, true);
  const caption = { size: text, anchor: "start" };
  label(reference.g, left, 26, mutant ? "Wild type" : "Reference", caption);
  const readName = label(camera, left, 522, "Sequencing read", caption);
  if (mutant) {
    for (const [y, stroke] of [
      [38, "var(--ink)"],
      [448, "var(--bg)"],
    ] as const) {
      el(camera, "rect", {
        x: baseX(mark) - pitch / 2 + 3,
        y: y + 3,
        width: pitch - 6,
        height: 38,
        rx: 4,
        fill: "none",
        stroke,
        "stroke-width": 3,
      });
    }
  }
  const mark2 = mutant ? bead(camera) : null;
  const head = el(camera, "path", {
    d: "M0 96V446",
    stroke: "var(--ink)",
    "stroke-width": 3,
    "stroke-linecap": "round",
  });

  return (q: number, corner: { x: number; y: number }, small: number) => {
    if (!show(root, Math.min(ramp(q, 5.5, 5.62), 1 - ramp(q, 6.34, 6.5)))) return;
    const out = ease(q, 6.05, 6.5);
    const from = { x: W / 2, y: 280 };
    camera.setAttribute(
      "transform",
      out
        ? place(
            { x: lerp(from.x, corner.x, out), y: lerp(from.y, corner.y, out) },
            zoom(1, small, out),
            from,
          )
        : "",
    );
    const t = ramp(q, 5.62, 5.97);
    set(window, { width: (seqWidth + 12) * t });
    const x = left + seqWidth * t;
    if (show(head, Math.min(ramp(t, 0, 0.04), 1 - ramp(t, 0.96, 1)))) {
      head.setAttribute("transform", `translate(${r2(x)} 0)`);
    }
    show(read.g, ramp(q, 5.6, 5.68));
    read.nodes.forEach((n, i) =>
      n.setAttribute("opacity", String(r2(ramp(x, baseX(i) - pitch * 0.4, baseX(i) + pitch * 0.3)))),
    );
    show(readName, ramp(q, 5.7, 5.8));
    // The bead rides the unrolled molecule, then climbs to the peak it names.
    if (mark2) {
      const up = ease(q, 5.84, 5.98);
      const peak = FLOOR - height(mark) - 26;
      mark2(baseX(mark), lerp(448, peak, up), 1, ramp(q, 5.84, 5.9));
    }
  };
}
