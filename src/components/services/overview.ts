import type { Stage } from "./stage";
import { ease, el, label, place, r2, ramp, set, show } from "./svg";

/** The whole job on one ring: every stage, joined by the same molecule. */
export function overview(root: SVGGElement, stage: Stage) {
  const { cx, wide } = stage;
  const cy = 280;
  const rx = wide ? 470 : 208;
  const ry = wide ? 200 : 212;
  const small = wide ? 1.18 : 0.86;

  // Drawn as a path from the top so it can be revealed clockwise.
  const d = `M${cx} ${cy - ry}A${rx} ${ry} 0 0 1 ${cx} ${cy + ry}A${rx} ${ry} 0 0 1 ${cx} ${cy - ry}`;
  const track = el(root, "g");
  const edge = el(track, "path", { d, fill: "none", stroke: "var(--ink)", "stroke-width": 17 });
  const core = el(track, "path", { d, fill: "none", stroke: "var(--bg)", "stroke-width": 11 });
  const rungs = el(track, "path", {
    d,
    fill: "none",
    stroke: "var(--ink)",
    "stroke-width": 14,
    "stroke-dasharray": "2.5 10",
  });
  const total = edge.getTotalLength();
  set(edge, { "stroke-dasharray": total });
  set(core, { "stroke-dasharray": total });
  // Reveal the rungs with a cover that retreats ahead of the line.
  const cover = el(track, "path", { d, fill: "none", stroke: "var(--bg)", "stroke-width": 20 });
  set(cover, { "stroke-dasharray": `${total} ${total}` });

  const nodes = Array.from({ length: 7 }, (_, i) => {
    const p = edge.getPointAtLength((total * i) / 7);
    const g = el(root, "g");
    el(g, "circle", { r: 62, fill: "var(--bg)" });
    return { x: p.x, y: p.y, g };
  });
  const line = { fill: "none", stroke: "var(--ink)", "stroke-width": 3, "stroke-linecap": "round", "stroke-linejoin": "round" };
  const solid = { fill: "var(--ink)" };

  // Sequence: three interlocking base pairs.
  [0, 1, 2].forEach((k) => {
    const x = -44 + k * 31;
    const s = k === 1 ? -7 : 7;
    el(nodes[0].g, "rect", { x, y: -42, width: 25, height: 40 + s, rx: 3, ...solid });
    el(nodes[0].g, "rect", { x: x + 1.5, y: s + 4, width: 22, height: 36 - s, rx: 3, ...line });
  });
  // Primers on separated strands.
  el(nodes[1].g, "path", { d: "M-46 -30H46M-46 30H46", ...line });
  el(nodes[1].g, "path", { d: "M46 -13H-4l12 11M-46 13H4l-12 -11", ...line, "stroke-width": 9 });
  // Tube.
  el(nodes[2].g, "path", { d: "M-25 -26V2L-9 42Q0 52 9 42L25 2V-26Z", ...line });
  el(nodes[2].g, "path", { d: "M-22 3H22L8 40Q0 48 -8 40Z", ...solid });
  el(nodes[2].g, "path", { d: "M-34 -27H34M-22 -39H22", ...line, "stroke-width": 9 });
  // Gel.
  el(nodes[3].g, "rect", { x: -46, y: -42, width: 92, height: 84, rx: 6, ...line });
  el(nodes[3].g, "path", { d: "M-33 -24h17M-33 -8h17M-33 8h17M-33 25h17", ...line, "stroke-width": 4 });
  el(nodes[3].g, "path", { d: "M-6 8h17M20 8h15", ...line, "stroke-width": 10, "stroke-linecap": "butt" });
  // Plasmid with its insert.
  el(nodes[4].g, "circle", { r: 36, ...line, "stroke-width": 15 });
  el(nodes[4].g, "circle", { r: 36, ...line, stroke: "var(--bg)", "stroke-width": 9 });
  el(nodes[4].g, "path", { d: "M-25 -25.9A36 36 0 0 1 25 -25.9", ...line, "stroke-width": 16, "stroke-linecap": "butt" });
  // Plate.
  el(nodes[5].g, "path", { d: "M-52 -4v11a52 34 0 0 0 104 0v-11", ...line });
  el(nodes[5].g, "ellipse", { cy: -4, rx: 52, ry: 34, ...line, fill: "var(--bg)" });
  for (const [x, y, r] of [[-26, -8, 7], [-6, -21, 5], [14, 0, 11], [-10, 12, 6], [33, -14, 5]]) {
    el(nodes[5].g, "ellipse", { cx: x, cy: y, rx: r, ry: r * 0.72, ...solid });
  }
  // Read.
  el(nodes[6].g, "path", {
    d: "M-50 34C-41 34 -41 -20 -34 -20S-26 34 -18 34",
    ...line,
    fill: "var(--ink)",
  });
  el(nodes[6].g, "path", {
    d: "M-26 34C-15 34 -15 -40 -6 -40S3 34 12 34M4 34C13 34 13 -12 22 -12S31 34 40 34M50 34H-50",
    ...line,
  });

  // Two voices in the middle.
  const talk = [el(root, "g"), el(root, "g")];
  const k = wide ? 1.06 : 0.8;
  const rise = wide ? 20 : 12;
  el(talk[0], "path", {
    d: "M-150 -86H70Q92 -86 92 -64V12Q92 34 70 34H-96L-140 68V34H-150Q-172 34 -172 12V-64Q-172 -86 -150 -86Z",
    ...solid,
  });
  [..."CTGGAA"].forEach((c, i) =>
    label(talk[0], -130 + i * 36, -14, c, { size: 32, weight: 600, fill: "var(--on-fill)" }),
  );
  el(talk[1], "path", {
    d: "M-20 14H140Q162 14 162 36V80Q162 102 140 102H132V132L92 102H-20Q-42 102 -42 80V36Q-42 14 -20 14Z",
    fill: "var(--bg)",
    stroke: "var(--ink)",
    "stroke-width": 3.5,
    "stroke-linejoin": "round",
  });
  el(talk[1], "path", { d: "M-12 45H132M-12 71H84", ...line, "stroke-width": 7 });

  const update = (q: number) => {
    if (!show(root, ramp(q, 6.1, 6.2))) return;
    const drawn = ease(q, 6.12, 6.86);
    set(edge, { "stroke-dashoffset": total * (1 - drawn) });
    set(core, { "stroke-dashoffset": total * (1 - drawn) });
    set(cover, { "stroke-dashoffset": -total * drawn });
    show(rungs, drawn > 0 ? 1 : 0);
    nodes.forEach((n, i) => {
      const reached = i === 6 ? ease(q, 6.36, 6.5) : ease(q, 6.14 + i * 0.1, 6.28 + i * 0.1);
      if (show(n.g, reached)) {
        n.g.setAttribute(
          "transform",
          place(n, small * (0.6 + 0.4 * reached), { x: 0, y: 0 }),
        );
      }
    });
    talk.forEach((g, i) => {
      const t = ease(q, 6.62 + i * 0.12, 6.84 + i * 0.13);
      if (show(g, t)) {
        g.setAttribute(
          "transform",
          `translate(${cx} ${r2(cy - rise + (1 - t) * 24)}) scale(${r2(k * (0.9 + 0.1 * t))})`,
        );
      }
    });
  };
  return { update, corner: nodes[6], small: 0.07 };
}
