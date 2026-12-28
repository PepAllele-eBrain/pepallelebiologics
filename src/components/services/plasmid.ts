import { lerp } from "../../lib/spring";
import { bead } from "./bead";
import type { Stage } from "./stage";
import {
  ease,
  el,
  label,
  place,
  r2,
  ramp,
  set,
  show,
  stripLine,
  stripPath,
  stripPoint,
  stripRungs,
  zoom,
  type Strip,
} from "./svg";

/** Where the plasmid sits inside the cell while the camera pulls back. */
export const cellSlot = (stage: Stage) => ({ x: stage.cx + (stage.wide ? 150 : 96), y: stage.cy });

/**
 * The molecule from gel to sequencer: a band becomes the insert, is cut, bends
 * and closes the vector; the ring goes into a cell, comes back from the picked
 * colony and unrolls into the sequencing read.
 */
export function plasmid(root: SVGGElement, stage: Stage) {
  const { cx, ring, mutant, laneX, focusLane, gel, bandWidth, text } = stage;
  const { R, T, overhang: o, insert: L } = ring;
  const around = 2 * Math.PI * R;
  const top = ring.y - R;

  const world = el(root, "g");
  const vector = el(world, "g");
  const vectorBody = el(vector, "path", {
    fill: "var(--raised)",
    stroke: "var(--ink)",
    "stroke-width": 3,
    "stroke-linejoin": "round",
  });
  const vectorRungs = el(vector, "path", {
    fill: "none",
    stroke: "var(--mute)",
    "stroke-width": 2,
    "stroke-linecap": "round",
  });
  const gene = el(vector, "path", {
    fill: "none",
    stroke: "var(--ink-3)",
    "stroke-width": T * 0.42,
  });
  const tipShape = () =>
    el(world, "path", {
      fill: "var(--bg)",
      stroke: "var(--ink-3)",
      "stroke-width": 2.5,
      "stroke-linejoin": "round",
    });
  const tips = [tipShape(), tipShape()];
  const insertBody = el(world, "path", { fill: "var(--ink)", "stroke-linejoin": "round" });
  const insertRungs = el(world, "path", {
    fill: "none",
    stroke: "var(--on-fill)",
    "stroke-width": 2,
    "stroke-linecap": "round",
  });
  const seam = el(world, "path", { fill: "none", stroke: "var(--on-fill)", "stroke-width": 2 });
  const flatRing = el(world, "ellipse", { fill: "none", stroke: "var(--ink)" });

  /* Overhang bases. Each pair of cut ends is complementary. */
  const cell = o / 4;
  const letterSize = stage.wide ? 20 : 18;
  const letters: { node: SVGTextElement; s: number; r: number; onInsert: boolean }[] = [];
  const write = (value: string, from: number, r: number, onInsert: boolean) =>
    [...value].forEach((c, k) =>
      letters.push({
        node: label(world, 0, 0, c, {
          size: letterSize,
          weight: 600,
          fill: onInsert ? "var(--on-fill)" : "var(--ink)",
        }),
        s: from + (k + 0.5) * cell,
        r,
        onInsert,
      }),
    );
  write("AATT", -L / 2 - o, T / 4, true);
  write("TTAA", -L / 2 - o, -T / 4, false);
  write("TCGA", L / 2, -T / 4, true);
  write("AGCT", L / 2, T / 4, false);

  const names = el(world, "g");
  const size = text + 1;
  label(names, cx, top + T + 34, "Insert", { size, fill: "var(--ink)" });
  label(names, cx, ring.y + (stage.wide ? -34 : 76), "Vector", { size, fill: "var(--ink)" });
  label(names, cx - R + T / 2 + 18, ring.y - 34, "Resistance gene", { size: text, anchor: "start" });
  const mark = mutant ? bead(world) : null;

  const start = { x: laneX(focusLane), y: gel.runY };
  const readY = 470;

  return (q: number) => {
    if (q <= 3 || !show(root, 1 - ramp(q, 5.86, 5.92))) return void show(root, 0);

    const unroll = ease(q, 5.36, 5.68);
    const back = q > 4.95;

    /* The camera: ring shrinks into the cell, then returns from the colony. */
    const slot = cellSlot(stage);
    let transform = "";
    let visible = 1;
    if (q > 4.2 && q <= 4.58) {
      const t = ease(q, 4.2, 4.52);
      const scale = zoom(1, (stage.wide ? 54 : 44) / R, t);
      transform = place(
        { x: lerp(cx, slot.x, t), y: lerp(ring.y, slot.y, t) },
        scale,
        { x: cx, y: ring.y },
      );
    } else if (q > 4.58 && q <= 5.02) {
      const t = ease(q, 4.58, 4.85);
      const scale = zoom((stage.wide ? 54 : 44) / R, (0.04 * (stage.wide ? 54 : 44)) / R, t);
      transform = place(
        { x: lerp(slot.x, stage.pick.x, t), y: lerp(slot.y, stage.pick.y, t) },
        scale,
        { x: cx, y: ring.y },
      );
      visible = 1 - ramp(q, 4.74, 4.82);
    } else if (q > 5.02 && q < 5.36) {
      const t = ease(q, 5.03, 5.34);
      transform = place(
        {
          x: lerp(stage.pick.x, cx, t),
          y: lerp(stage.pick.y, ring.y, t),
        },
        zoom(0.05, 1, t),
        { x: cx, y: ring.y },
      );
      visible = ramp(q, 5.03, 5.1);
    }
    show(root, visible * (1 - ramp(q, 5.86, 5.92)));
    world.setAttribute("transform", transform);

    /* Mutagenesis carries one closed ring, first seen edge-on as a band. */
    if (mutant && !back) {
      const t = ease(q, 3.02, 3.56);
      const rx = lerp(bandWidth / 2 - 8, R, t);
      const ry = lerp(1, R, ease(q, 3.1, 3.58));
      const x = lerp(start.x, cx, t);
      const y = lerp(start.y, ring.y, t);
      show(flatRing, 1);
      set(flatRing, { cx: x, cy: y, rx, ry, "stroke-width": lerp(16, T * 0.72, t) });
      const a = stage.markOffset / stage.seqWidth;
      mark?.(
        x + rx * Math.sin(a * 2 * Math.PI * t),
        y - ry * Math.cos(a * 2 * Math.PI * t),
        lerp(0.9, 1.7, t),
      );
      for (const node of [vector, insertBody, insertRungs, seam, names, ...tips]) show(node, 0);
      for (const l of letters) show(l.node, 0);
      return;
    }
    show(flatRing, 0);

    /* The insert as a strip: length, thickness, bend and position. */
    const lift = ease(q, 3.02, 3.4);
    const bendT = ease(q, 3.62, 3.92);
    const seat = ease(q, 4.03, 4.18);
    const hover = ring.hover * (1 - seat);
    const thick = back
      ? lerp(mutant ? T * 0.72 : T, 44, unroll)
      : lerp(17, T, lift);
    const fullLength = mutant ? around - 0.5 : L;
    const length = back
      ? lerp(fullLength, stage.seqWidth, unroll)
      : lerp(bandWidth - 2 * o * lift, L, lift);
    const bend = back ? (1 - unroll) / R : bendT / (R + hover);
    const strip: Strip = {
      cx: lerp(start.x, cx, back ? 1 : lift),
      y: back
        ? lerp(top, readY, unroll)
        : lerp(start.y, lerp(stage.wide ? 150 : 130, top - hover, bendT), lift),
      bend,
    };

    const cut = ease(q, 3.42, 3.62);
    const lap = back ? (mutant ? 0 : o * (1 - unroll)) : o * lift;
    const outer = [-length / 2 - lap, length / 2] as const;
    const inner = [-length / 2, length / 2 + lap] as const;
    const blunt = 26 * lift;
    show(insertBody, 1);
    set(insertBody, {
      d:
        cut > 0 || back
          ? stripPath(strip, outer, inner, thick)
          : stripPath(
              strip,
              [-length / 2 - lap, length / 2 + lap],
              [-length / 2 - lap, length / 2 + lap],
              thick,
            ),
    });
    if (show(insertRungs, back ? 1 - ramp(unroll, 0.3, 0.7) : ease(q, 3.3, 3.45))) {
      set(insertRungs, {
        d: stripRungs(strip, -length / 2 + 8, length / 2 - 8, 17, thick * 0.3),
      });
    }
    if (show(seam, back ? 1 - ramp(unroll, 0.3, 0.7) : ease(q, 3.3, 3.45))) {
      set(seam, { d: stripLine(strip, inner[0], outer[1], 0) });
    }
    mark?.(
      stripPoint(strip, (stage.markOffset / stage.seqWidth) * length, thick / 2).x,
      stripPoint(strip, (stage.markOffset / stage.seqWidth) * length, 0).y -
        lerp(0, thick / 2, unroll),
      lerp(1.7, 1, unroll),
    );

    /* What the enzymes trim from each end of the insert. */
    tips.forEach((tip, side) => {
      const gone = ease(q, 3.46, 3.72);
      if (!show(tip, back ? 0 : Math.min(ramp(q, 3.4, 3.42), 1 - ramp(q, 3.6, 3.72)))) return;
      const dir = side ? 1 : -1;
      const h = length / 2;
      const far = h + o + blunt;
      const near = [h + o, h] as const;
      const [a, b] = side
        ? [[near[1], far] as const, [near[0], far] as const]
        : [[-far, -near[0]] as const, [-far, -near[1]] as const];
      const mid = stripPoint(strip, dir * far, 0);
      set(tip, {
        d: stripPath(strip, a, b, thick),
        transform: `translate(${r2(dir * 60 * gone)} ${r2(150 * gone * gone)}) rotate(${r2(dir * 50 * gone)} ${r2(mid.x)} ${r2(mid.y)})`,
      });
    });

    /* The vector: arrives closed, is cut open, and waits. */
    const arrive = ease(q, 3.24, 3.56);
    const vectorIn = back ? (mutant ? 0 : 1 - ramp(q, 5.36, 5.46)) : arrive;
    if (show(vector, vectorIn)) {
      const open = back ? 1 : ease(q, 3.5, 3.74);
      const home: Strip = { cx, y: top, bend: 1 / R };
      const half = (L / 2) * open;
      const lapV = o * open;
      const seated = back ? 1 : seat;
      const clear = lerp(2, 0, seated);
      set(vectorBody, {
        d: stripPath(
          home,
          [half + clear, around - half - lapV - clear],
          [half + lapV + clear, around - half - clear],
          T,
        ),
      });
      set(vectorRungs, {
        d: stripRungs(home, L / 2 + o + 12, around - L / 2 - o - 12, 17, T * 0.3),
      });
      // The resistance gene that later lets only transformed cells grow.
      set(gene, { d: stripLine(home, around * 0.735, around * 0.845, 0) });
      vector.setAttribute(
        "transform",
        back
          ? ""
          : `translate(0 ${r2((1 - arrive) * 460)}) rotate(${r2((1 - arrive) * 80)} ${cx} ${ring.y})`,
      );
    }
    for (const l of letters) {
      const seen = back ? (mutant ? 0 : 1 - ramp(q, 5.36, 5.42)) : ease(q, 3.6, 3.76);
      if (!show(l.node, seen)) continue;
      const host = l.onInsert ? strip : { cx, y: top, bend: 1 / R };
      const p = stripPoint(host, l.s, l.r);
      l.node.setAttribute(
        "transform",
        `translate(${r2(p.x)} ${r2(p.y)}) rotate(${r2(p.angle)}) translate(0 ${r2(letterSize * 0.36)})`,
      );
    }
    show(names, back ? 0 : Math.min(ramp(q, 3.86, 3.97), 1 - ramp(q, 4.12, 4.24)));
  };
}
