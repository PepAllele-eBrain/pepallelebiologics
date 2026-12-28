import { lerp } from "../../lib/spring";
import { bead } from "./bead";
import { PAN, type Stage } from "./stage";
import { ease, el, label, place, r2, ramp, show, zoom } from "./svg";

const LADDER = [132, 164, 196, 230, 268, 312, 360, 414, 470];
const EXPECTED = 5;

/** Bands run from the wells toward the positive end; small ones run farther. */
export function gelRun(root: SVGGElement, stage: Stage) {
  const { gel, lanes, laneX, bandWidth: bw, focusLane, mutant, wide, text } = stage;
  const pan = el(root, "g");
  const camera = el(pan, "g");

  el(camera, "rect", {
    x: gel.x,
    y: gel.y,
    width: gel.w,
    height: gel.h,
    rx: 12,
    fill: "var(--surface)",
    stroke: "var(--ink)",
    "stroke-width": 3,
  });
  // Electrodes: DNA is negative and travels to the positive end.
  const sign = gel.x + (wide ? 26 : 16);
  el(camera, "path", {
    d: `M${sign - 7} ${gel.wellY}h14M${sign - 7} ${gel.y + gel.h - 26}h14m-7 -7v14`,
    stroke: "var(--ink-2)",
    "stroke-width": 2.5,
    "stroke-linecap": "round",
  });

  const reference = el(camera, "g");
  const last = stage.products[stage.products.length - 1];
  el(reference, "path", {
    d: `M${r2(laneX(0) + bw / 2 + 6)} ${gel.runY}H${r2(laneX(last) + bw / 2)}`,
    stroke: "var(--ink-3)",
    "stroke-width": 1.5,
    "stroke-dasharray": "2 7",
    "stroke-linecap": "round",
  });

  lanes.forEach((_, i) =>
    el(camera, "rect", {
      x: laneX(i) - bw / 2 - 3,
      y: gel.wellY - 9,
      width: bw + 6,
      height: 18,
      rx: 3,
      fill: "var(--bg)",
      stroke: "var(--ink-2)",
      "stroke-width": 2,
    }),
  );

  /* Lane names, with one name across neighbouring product lanes. */
  const name = (x: number, value: string) =>
    label(camera, x, gel.y - 18, value, { size: text, fill: "var(--ink)" });
  name(laneX(0), "Ladder");
  const middle = (laneX(stage.products[0]) + laneX(last)) / 2;
  name(middle, "Product");
  if (stage.products.length > 1) {
    const gap = 46;
    el(camera, "path", {
      d: `M${r2(laneX(stage.products[0]) - bw / 2)} ${gel.y - 24}H${r2(middle - gap)}M${r2(middle + gap)} ${gel.y - 24}H${r2(laneX(last) + bw / 2)}`,
      stroke: "var(--mute)",
      "stroke-width": 1.5,
    });
  }
  lanes.forEach((l, i) => {
    if (l.kind === "empty") name(laneX(i), "No template");
    if (l.kind === "digest") name(laneX(i), "Digested template");
  });

  type Band = { node: SVGRectElement; end: number; lane: number; focus: boolean };
  const bands: Band[] = [];
  const add = (lane: number, end: number, height: number, fill: string, inset = 0) => {
    bands.push({
      node: el(camera, "rect", {
        x: laneX(lane) - bw / 2 + inset,
        width: bw - inset * 2,
        height,
        y: -height / 2,
        rx: 3,
        fill,
      }),
      end,
      lane,
      focus: lane === focusLane,
    });
  };
  lanes.forEach((l, lane) => {
    if (l.kind === "ladder") {
      LADDER.forEach((y, i) =>
        add(lane, y, i === EXPECTED ? 12 : i % 3 ? 5 : 8, "var(--ink-2)"),
      );
    } else if (l.kind === "product") {
      add(lane, gel.runY, 17, "var(--ink)");
    } else if (l.kind === "digest") {
      // Many short pieces of the parental plasmid, near the front.
      [424, 440, 454, 466, 480, 492].forEach((y, i) =>
        add(lane, y, 3, "var(--ink-3)", 8 + (i % 3) * 5),
      );
    }
  });
  const beads = mutant ? stage.products.map((lane) => ({ lane, put: bead(camera) })) : [];

  return (q: number) => {
    const t = ease(q, PAN.from, PAN.to);
    if (!show(root, Math.min(t > 0 ? 1 : 0, 1 - ramp(q, 3.1, 3.32)))) return;
    pan.setAttribute("transform", `translate(0 ${r2(PAN.distance * (1 - t))})`);
    const focus = { x: laneX(focusLane), y: gel.runY };
    const z = zoom(1, 4, ease(q, 3.02, 3.36));
    if (z > 1) camera.setAttribute("transform", place(focus, z, focus));
    else camera.removeAttribute("transform");

    const run = ease(q, 2.42, 2.97);
    const loaded = ramp(q, 2.34, 2.44);
    for (const band of bands) {
      if (!show(band.node, band.focus && q > 3 ? 0 : loaded)) continue;
      band.node.setAttribute(
        "transform",
        `translate(0 ${r2(lerp(gel.wellY, band.end, run))})`,
      );
    }
    for (const b of beads) {
      b.put(
        laneX(b.lane),
        lerp(gel.wellY, gel.runY, run),
        0.9,
        b.lane === focusLane && q > 3 ? 0 : loaded,
      );
    }
    show(reference, ramp(q, 2.88, 2.99));
  };
}
