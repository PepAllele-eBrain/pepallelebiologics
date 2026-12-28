import { clamp, lerp } from "../../lib/spring";
import { bead } from "./bead";
import { PAN, type Stage } from "./stage";
import { ease, el, place, r2, ramp, set, show, zoom } from "./svg";

/** A strip of PCR tubes. The middle one is ours. */
export function tube(root: SVGGElement, stage: Stage) {
  const { cx, tube: t, tubeHalf } = stage;
  const camera = el(root, "g");

  const wall = (half: number) =>
    `M${-half} ${t.top}V${t.shoulder}L${-t.tipHalf - (half - t.half)} ${t.tip - 24}Q${-t.tipHalf + 6} ${t.tip + 4} 0 ${t.tip + 4}Q${t.tipHalf - 6} ${t.tip + 4} ${t.tipHalf + (half - t.half)} ${t.tip - 24}L${half} ${t.shoulder}V${t.top}Z`;

  const levels: ((y: number) => void)[] = [];
  const pitch = 292;
  el(camera, "path", {
    d: `M${cx - pitch * 3} ${t.top - 6}H${cx + pitch * 3}`,
    stroke: "var(--mute)",
    "stroke-width": 9,
  });
  for (const k of [-3, 3, -2, 2, -1, 1, 0]) {
    const ours = k === 0;
    const line = ours ? "var(--ink)" : "var(--mute)";
    const g = el(camera, "g", { transform: `translate(${cx + k * pitch} 0)` });
    el(g, "path", { d: wall(t.half), fill: "var(--bg)" });
    const liquid = el(g, "path", {
      fill: "var(--ink)",
      "fill-opacity": ours ? 0.12 : 0.06,
    });
    const surface = el(g, "path", {
      fill: "none",
      stroke: ours ? "var(--ink-2)" : "var(--mute)",
      "stroke-width": 2,
      "stroke-linecap": "round",
    });
    el(g, "path", {
      d: wall(t.half),
      fill: "none",
      stroke: line,
      "stroke-width": ours ? 3.5 : 2,
      "stroke-linejoin": "round",
    });
    // Volume marks moulded into the wall.
    let marks = "";
    for (let i = 0; i < 4; i++) {
      const y = 176 + i * 30;
      marks += `M${tubeHalf(y) - 10} ${y}h${i % 2 ? -12 : -20}`;
    }
    el(g, "path", { d: marks, stroke: line, "stroke-width": 2, "stroke-linecap": "round" });
    // Rim and cap.
    el(g, "rect", {
      x: -t.half - 16,
      y: t.top - 13,
      width: 2 * t.half + 32,
      height: 15,
      rx: 4,
      fill: ours ? "var(--ink)" : "var(--mute)",
    });
    el(g, "path", {
      d: `M${-t.half + 8} ${t.top - 18}V${t.top - 44}Q${-t.half + 8} ${t.top - 58} ${-t.half + 22} ${t.top - 58}H${t.half - 22}Q${t.half - 8} ${t.top - 58} ${t.half - 8} ${t.top - 44}V${t.top - 18}Z`,
      fill: ours ? "var(--ink)" : "var(--bg)",
      stroke: line,
      "stroke-width": ours ? 0 : 2,
    });
    levels.push((y) => {
      const w = tubeHalf(y) - 2;
      set(liquid, {
        d: `M${-w} ${y}Q0 ${y + 12} ${w} ${y}V${Math.max(y, t.shoulder)}L${t.tipHalf - 1} ${t.tip - 25}Q${t.tipHalf - 7} ${t.tip + 2} 0 ${t.tip + 2}Q${-t.tipHalf + 7} ${t.tip + 2} ${-t.tipHalf + 1} ${t.tip - 25}L${-w} ${Math.max(y, t.shoulder)}Z`,
      });
      set(surface, { d: `M${-w} ${y}Q0 ${y + 12} ${w} ${y}` });
    });
  }
  for (const level of levels) level(226);

  return (q: number) => {
    const inView = Math.min(ramp(q, 1.46, 1.6), 1 - ramp(q, PAN.to - 0.02, PAN.to));
    if (!show(root, inView)) return;
    const z = zoom(9, 1, ease(q, 1.46, 1.96));
    const eye = { x: cx, y: 380 };
    camera.setAttribute("transform", place(eye, z, eye));
    root.setAttribute(
      "transform",
      `translate(0 ${r2(-PAN.distance * ease(q, PAN.from, PAN.to))})`,
    );
  };
}

/**
 * The copies: doubling with each cycle for a linear target; for a plasmid, one
 * more ring per cycle from the same parental template. Then loaded on the gel.
 */
export function copies(root: SVGGElement, stage: Stage) {
  const { slots, copyLength, mutant, laneX, lanes, products, gel } = stage;
  const count = mutant ? 10 : 16;
  const loaded = mutant ? lanes.findIndex((l) => l.kind === "digest") : -1;

  const items = slots.slice(0, count).map((slot, i) => {
    const g = el(root, "g");
    let mark: ReturnType<typeof bead> | null = null;
    if (mutant) {
      const r = copyLength / 2 - 3;
      if (i === 0) {
        // Parental plasmid: methylated, unmarked.
        el(g, "circle", { r, fill: "none", stroke: "var(--ink)", "stroke-width": 2.5 });
        let ticks = "";
        for (let k = 0; k < 5; k++) {
          const a = k * 1.2566 + 0.4;
          const c = Math.cos(a);
          const s = Math.sin(a);
          ticks += `M${r2(c * r)} ${r2(s * r)}L${r2(c * (r + 6))} ${r2(s * (r + 6))}`;
          el(g, "circle", { cx: c * (r + 7), cy: s * (r + 7), r: 2.8, fill: "var(--ink)" });
        }
        el(g, "path", { d: ticks, stroke: "var(--ink)", "stroke-width": 2.5 });
      } else {
        el(g, "circle", { r, fill: "none", stroke: "var(--ink)", "stroke-width": 7 });
        mark = bead(g);
        mark(0, -r, 0.62);
      }
    } else {
      el(g, "rect", {
        x: -copyLength / 2,
        y: -7.5,
        width: copyLength,
        height: 15,
        rx: 3,
        fill: "var(--ink)",
      });
      el(g, "path", {
        d: `M${-copyLength / 2 + 5} 0H${copyLength / 2 - 5}`,
        stroke: "var(--on-fill)",
        "stroke-width": 2,
      });
    }
    const parent = mutant || i < 2 ? 0 : i - 2 ** Math.floor(Math.log2(i));
    const target =
      mutant && i === 0
        ? laneX(loaded)
        : laneX(products[i % products.length]);
    return { g, slot, parent, target };
  });

  /** Where copy i is during amplification, following its parent if unborn. */
  const born = (i: number) =>
    mutant
      ? 1.78 + (i / count) * 0.17
      : i < 2
        ? 0
        : 1.8 + (Math.floor(Math.log2(i)) - 1) * 0.06;
  const span = 0.065;

  return (q: number) => {
    if (!show(root, Math.min(ramp(q, 1.72, 1.8), q < 2.6 ? 1 : 0))) return;
    const s0 = zoom(stage.seqWidth / copyLength, 1, ease(q, 1.46, 1.96));
    const pan = -PAN.distance * ease(q, PAN.from, PAN.to);
    const wellY = gel.wellY + PAN.distance + pan;

    items.forEach(({ g, slot, parent, target }, i) => {
      // The first copies continue the two duplexes from the bench drawing.
      const travel = i < 2 && !mutant ? ease(q, 1.46, 1.96) : 1;
      const from = items[parent].slot;
      const t = i < (mutant ? 1 : 2) ? 1 : ease(q, born(i), born(i) + span);
      let x = lerp(from.x, slot.x, t);
      let y = lerp(from.y, slot.y, t);
      if (travel < 1) {
        const side = stage.cy + (i ? 132 : -132);
        x = lerp(stage.cx, slot.x, travel);
        y = lerp(side, slot.y, travel);
      }
      const leave = PAN.from + 0.03 + (i / count) * 0.16;
      const fall = ease(q, leave, leave + 0.26);
      const carried = y + pan;
      // Out along the middle of the tube, then across to a well.
      const out = ease(fall, 0, 0.5);
      const down = ease(fall, 0.4, 1);
      const px = lerp(lerp(x, stage.cx, out), target, down);
      const py = lerp(lerp(carried, stage.tube.tip + 20 + pan, out), wellY, down);
      const alive = i < (mutant ? 1 : 2) ? 1 : t > 0 ? 1 : 0;
      const sunk = 1 - ramp(fall, 0.9, 1);
      if (!show(g, alive * sunk)) return;
      const turn = slot.turn * (1 - fall) * travel;
      const size = (i < 2 || mutant ? clamp(s0, 1, 6) : Math.min(s0, 1.4)) * lerp(1, 0.8, fall);
      g.setAttribute(
        "transform",
        `translate(${r2(px)} ${r2(py)}) rotate(${r2(turn)}) scale(${r2(size)})`,
      );
    });
  };
}
