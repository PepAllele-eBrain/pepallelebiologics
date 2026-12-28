import { lerp } from "../../lib/spring";
import { bead } from "./bead";
import { cellSlot } from "./plasmid";
import type { Stage } from "./stage";
import { ease, el, label, place, r2, ramp, scatter, show, zoom } from "./svg";

/** An E. coli cell taking the plasmid, then the colonies it founds. */
export function cell(root: SVGGElement, stage: Stage) {
  const { cx, cy, wide, pick } = stage;
  const w = wide ? 700 : 480;
  const h = wide ? 270 : 210;
  const x = cx - w / 2;
  const y = cy - h / 2;
  const slot = cellSlot(stage);

  // Pili and flagella.
  let hairs = "";
  for (let i = 0; i < 26; i++) {
    const t = (i + 0.5) / 26;
    const px = x + h / 2 + t * (w - h);
    const lean = (scatter(i) - 0.5) * 16;
    const long = 16 + scatter(i + 30) * 12;
    hairs += `M${r2(px)} ${y}l${r2(lean)} ${-r2(long)}M${r2(px + 9)} ${y + h}l${r2(lean)} ${r2(long)}`;
  }
  el(root, "path", { d: hairs, stroke: "var(--mute)", "stroke-width": 2, "stroke-linecap": "round" });
  el(root, "path", {
    d: `M${x + 6} ${cy - 24}c-40 -40 -60 40 -100 0s-60 40 -100 0s-60 40 -100 0M${x + 6} ${cy + 26}c-40 -40 -60 40 -100 0s-60 40 -100 0s-60 40 -100 0`,
    fill: "none",
    stroke: "var(--ink-3)",
    "stroke-width": 3.5,
    "stroke-linecap": "round",
  });
  el(root, "rect", {
    x,
    y,
    width: w,
    height: h,
    rx: h / 2,
    fill: "var(--surface)",
    stroke: "var(--ink)",
    "stroke-width": 5,
  });
  el(root, "rect", {
    x: x + 13,
    y: y + 13,
    width: w - 26,
    height: h - 26,
    rx: h / 2 - 13,
    fill: "none",
    stroke: "var(--ink-3)",
    "stroke-width": 2,
  });
  // The chromosome: one long closed loop, folded on itself.
  const lobes = 9;
  let loop = "";
  const centre = { x: cx - w * 0.17, y: cy };
  for (let i = 0; i <= 180; i++) {
    const a = (i / 180) * Math.PI * 2;
    const k = 0.66 + 0.34 * Math.cos(a * lobes) + 0.08 * Math.sin(a * 4);
    loop += `${i ? "L" : "M"}${r2(centre.x + Math.cos(a + 0.35 * Math.sin(a * lobes)) * w * 0.235 * k)} ${r2(centre.y + Math.sin(a + 0.35 * Math.sin(a * lobes)) * h * 0.37 * k)}`;
  }
  el(root, "path", {
    d: loop + "Z",
    fill: "none",
    stroke: "var(--ink-3)",
    "stroke-width": 3,
    "stroke-linejoin": "round",
  });

  return (q: number) => {
    if (!show(root, Math.min(ramp(q, 4.22, 4.3), 1 - ramp(q, 4.8, 4.86)))) return;
    const into = ease(q, 4.2, 4.52);
    const out = ease(q, 4.58, 4.85);
    const ringAt = lerp(stage.ring.y, slot.y, into);
    const z = zoom(5, 1, into) * zoom(1, 0.04, out);
    root.setAttribute(
      "transform",
      place(
        {
          x: lerp(lerp(cx, slot.x, into), pick.x, out),
          y: lerp(ringAt, pick.y, out),
        },
        z,
        slot,
      ),
    );
  };
}

export function plate(root: SVGGElement, stage: Stage) {
  const { plate: p, pick, mutant, wide, text } = stage;
  const squash = Math.max(0.62, p.ry / p.rx);
  const depth = wide ? 40 : 34;
  const world = el(root, "g");

  const rim = (rx: number, ry: number, y = p.y) => ({ cx: p.x, cy: y, rx, ry });
  el(world, "path", {
    d: `M${p.x - p.rx} ${p.y}v${depth}a${p.rx} ${p.ry} 0 0 0 ${2 * p.rx} 0v${-depth}`,
    fill: "var(--raised)",
    stroke: "var(--ink)",
    "stroke-width": 3.5,
  });
  el(world, "ellipse", {
    ...rim(p.rx, p.ry),
    fill: "var(--bg)",
    stroke: "var(--ink)",
    "stroke-width": 3.5,
  });
  el(world, "ellipse", {
    ...rim(p.rx - 16, p.ry - 13, p.y + 3),
    fill: "var(--surface)",
    stroke: "var(--ink-3)",
    "stroke-width": 1.5,
  });

  // The loop comes in from the upper right.
  const ux = 0.83;
  const uy = -0.56;
  const reach = wide ? 190 : 130;

  /* Colonies on a sunflower grid, keeping clear of labels and the pick. */
  const size = wide ? 17 : 15;
  const spare = { x: p.x - p.rx * 0.46, y: p.y + p.ry * 0.16 };
  const clear = (x: number, y: number, at: { x: number; y: number }, half: number) =>
    Math.abs(x - at.x) < half && y > at.y - size * 2.3 && y < at.y + 58;
  const names = el(world, "g");
  const colonies: { node: SVGEllipseElement; r: number; late: number }[] = [];
  const colony = (x: number, y: number, r: number, hollow: boolean, late: number) => {
    const node = el(world, "ellipse", {
      cx: x,
      cy: y,
      fill: hollow ? "var(--surface)" : "var(--ink-3)",
      stroke: hollow ? "var(--ink-2)" : "none",
      "stroke-width": 2.5,
    });
    colonies.push({ node, r, late });
    return node;
  };
  const total = wide ? 58 : 44;
  for (let i = 0; i < total; i++) {
    const rho = Math.sqrt((i + 0.6) / total) * 0.88;
    const a = i * 2.39996 + 0.6;
    const x = p.x + Math.cos(a) * rho * (p.rx - 26) + (scatter(i) - 0.5) * 22;
    const y = p.y + 2 + Math.sin(a) * rho * (p.ry - 22) + (scatter(i + 9) - 0.5) * 14;
    const half = (wide ? 78 : 74) + (mutant ? 26 : 0);
    if (clear(x, y, pick, half) || (!mutant && clear(x, y, spare, half))) continue;
    // Keep the loop's path open so its wire reads.
    const ahead = (x - pick.x) * ux + (y - pick.y) * uy;
    const aside = Math.abs((x - pick.x) * uy - (y - pick.y) * ux);
    if (ahead > 0 && aside < (ahead > reach - 40 ? 40 : 20)) continue;
    colony(x, y, size * (0.5 + scatter(i + 60) * 0.5), !mutant && i % 4 === 1, scatter(i + 90));
  }
  if (!mutant) {
    colony(spare.x, spare.y, size, true, 0.2);
    label(names, spare.x, spare.y + 42, "Empty vector", { size: text });
  }
  const picked = colony(pick.x, pick.y, size * 1.12, false, 0);
  picked.setAttribute("fill", "var(--ink)");
  label(names, pick.x, pick.y + 46, mutant ? "Picked clone" : "Positive clone", {
    size: text,
    fill: "var(--ink)",
    weight: 600,
  });
  const mark = mutant ? bead(names) : null;

  // Inoculating loop.
  const tool = el(world, "g");
  const lrx = size * 1.75;
  const lry = lrx * squash;
  const at = (d: number) => `${r2(pick.x + ux * d)} ${r2(pick.y + uy * d)}`;
  const wire = `M${at(lrx * 0.86)}L${at(reach)}`;
  for (const [stroke, w] of [
    ["var(--surface)", 13],
    ["var(--ink)", 4.5],
  ] as const) {
    el(tool, "path", { d: wire, stroke, "stroke-width": w, "stroke-linecap": "round" });
    el(tool, "ellipse", {
      cx: pick.x,
      cy: pick.y,
      rx: lrx,
      ry: lry,
      fill: "none",
      stroke,
      "stroke-width": w,
      opacity: stroke === "var(--ink)" ? 1 : 0,
    });
  }
  for (const [stroke, w] of [
    ["var(--bg)", 34],
    ["var(--ink)", 22],
  ] as const) {
    el(tool, "path", { d: `M${at(reach)}L${at(wide ? 340 : 420)}`, stroke, "stroke-width": w, "stroke-linecap": "round" });
  }

  return (q: number) => {
    if (!show(root, Math.min(ramp(q, 4.66, 4.76), 1 - ramp(q, 5.1, 5.3)))) return;
    const z =
      q <= 5 ? zoom(12, 1, ease(q, 4.6, 4.98)) : zoom(1, 4, ease(q, 5.03, 5.34));
    world.setAttribute("transform", place(pick, z, pick));
    for (const c of colonies) {
      const from = 4.7 + c.late * 0.08;
      const r = c.r * ease(q, from, from + 0.16);
      c.node.setAttribute("rx", String(r2(r)));
      c.node.setAttribute("ry", String(r2(r * squash)));
    }
    mark?.(pick.x - (wide ? 72 : 80), pick.y + 40, 0.75);
    show(names, Math.min(ramp(q, 4.92, 4.99), 1 - ramp(q, 5.02, 5.1)));
    const away = 1 - ease(q, 4.8, 4.99);
    tool.setAttribute("transform", `translate(${r2(ux * 700 * away)} ${r2(uy * 700 * away)})`);
  };
}
