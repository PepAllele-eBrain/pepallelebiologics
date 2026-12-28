import type { Base } from "../../lib/genetics";
import { ease, el, label, place, r2, ramp, set, show, zoom } from "./svg";
import type { Stage } from "./stage";
import { bead } from "./bead";

/** Half the height of a flat base pair, and the backbone's weight. */
const A = 86;
const SPINE = 13;
/** Purines (A, G) are two rings and reach further than pyrimidines (C, T). */
const SEAM = 13;
const GAP = 5;
/** Bases stop here, so they never cross a spine passing behind them. */
const REST = SPINE / 2 + 3;
const isPurine = (b: Base) => b === "A" || b === "G";
const BONDS = (b: Base) => (b === "G" || b === "C" ? 3 : 2);

/** Sequence, primers, extension, then the pull back into the tube. */
export function ladder(root: SVGGElement, stage: Stage) {
  const { seq, pair, product, productPair, baseX, mark, mutant, cx, cy, pitch, wide } =
    stage;
  const n = seq.length;
  const width = pitch - (wide ? 7 : 6);
  const letter = wide ? 23 : 21;

  // Two duplexes: the top strand's and the bottom strand's. Back halves of the
  // helix sit behind the bases, front halves over them.
  const layer = () => [el(root, "g"), el(root, "g")] as const;
  const back = layer();
  const clamps = layer();
  const rungs = layer();
  const front = layer();
  const extras = el(root, "g");

  const seamOf = (i: number) => (isPurine(seq[i]) ? SEAM : -SEAM);

  /** One base: a solid key hanging from the top spine or standing on the lower. */
  function key(parent: Element, base: Base, seam: number, upper: boolean, solid: boolean, framed = false) {
    const g = el(parent, "g");
    const y = upper ? -A + REST : seam + GAP;
    const height = A - REST - GAP + (upper ? seam : -seam);
    const box = { x: -width / 2, y, width, height, rx: 4 };
    el(g, "rect", {
      ...box,
      fill: "var(--raised)",
      stroke: "var(--ink-3)",
      "stroke-width": 1.5,
    });
    const fill = el(g, "rect", { ...box, fill: "var(--ink)", opacity: solid ? 1 : 0 });
    const text = label(g, 0, upper ? -A / 2 + 6 : A / 2 + 10, base, {
      size: letter,
      weight: 600,
      fill: solid ? "var(--on-fill)" : "var(--ink)",
    });
    // The base being changed wears the same frame here as in the final read.
    const frame = framed
      ? el(g, "rect", {
          x: -width / 2 + 3,
          y: (upper ? -A / 2 - 2 : A / 2 + 2) - 17,
          width: width - 6,
          height: 34,
          rx: 4,
          fill: "none",
          "stroke-width": 3,
          stroke: solid ? "var(--on-fill)" : "var(--ink)",
        })
      : null;
    return { g, fill, text, frame };
  }

  const templates = [seq, pair].map((strand, side) =>
    strand.map((b, i) => key(rungs[side], b, seamOf(i), side === 0, side === 0, mutant && side === 0 && i === mark)),
  );
  // New strands. The coding copy pairs with the bottom template (group 1) and
  // the complementary copy with the top template (group 0).
  const copies = [productPair, product].map((strand, group) =>
    strand.map((b, i) => key(rungs[group], b, seamOf(i), group === 1, true, mutant && i === mark)),
  );
  const bonds = [0, 1].map((group) =>
    seq.map((b, i) => {
      const count = BONDS(b);
      let d = "";
      for (let k = 0; k < count; k++) {
        const x = (k - (count - 1) / 2) * 7;
        d += `M${x} ${seamOf(i) - GAP + 1}V${seamOf(i) + GAP - 1}`;
      }
      return el(rungs[group], "path", {
        d,
        stroke: "var(--ink)",
        "stroke-width": 2,
        "stroke-linecap": "round",
      });
    }),
  );

  const halo = { fill: "none", "stroke-linecap": "butt", "stroke-linejoin": "round" };
  const spines = [0, 1].map((side) => ({
    backEdge: el(back[side], "path", { ...halo, stroke: "var(--ink)", "stroke-width": SPINE }),
    backCore: el(back[side], "path", { ...halo, stroke: "var(--raised)", "stroke-width": SPINE - 5 }),
    halo: el(front[side], "path", { ...halo, stroke: "var(--bg)", "stroke-width": SPINE + 9 }),
    edge: el(front[side], "path", { ...halo, stroke: "var(--ink)", "stroke-width": SPINE }),
    caps: [0, 1].map(() => el(front[side], "circle", { r: SPINE / 2, fill: "var(--ink)" })),
    core: el(front[side], "path", { ...halo, stroke: "var(--raised)", "stroke-width": SPINE - 5 }),
  }));

  // Polymerase rides the growing 3' end.
  const enzymes = [0, 1].map((group) => {
    const g = el(clamps[group], "g");
    el(g, "path", {
      d: "M-58 -118C-20 -140 62 -128 84 -78C100 -40 100 38 84 78C62 128 -20 140 -58 118C-86 100 -72 62 -72 0C-72 -62 -86 -100 -58 -118Z",
      fill: "var(--surface)",
      stroke: "var(--ink)",
      "stroke-width": 2.5,
    });
    return g;
  });

  // Primer and growing-strand spines, with a half arrowhead at the 3' end.
  const grown = [0, 1].map((group) =>
    el(front[group], "path", {
      fill: "none",
      stroke: "var(--ink)",
      "stroke-width": SPINE,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    }),
  );
  const tails = [0, 1].map((group) =>
    el(front[group], "path", {
      fill: "none",
      stroke: "var(--ink)",
      "stroke-width": SPINE,
      "stroke-linecap": "round",
      "stroke-dasharray": "0.1 17",
    }),
  );

  /* Labels and the mark */
  const size = stage.text;
  const ends = [
    ["5′", 0, -1],
    ["3′", 0, 1],
    ["3′", 1, -1],
    ["5′", 1, 1],
  ].map(([value, side, dir]) => ({
    node: label(extras, 0, 0, value as string, { size }),
    side: side as number,
    dir: dir as number,
  }));
  const names = el(extras, "g");
  const edge = baseX(0) - width / 2;
  if (mutant) {
    label(names, baseX(mark), cy + 6, "Mutagenic primers", { size, fill: "var(--ink)" });
  } else {
    label(names, edge + (wide ? 26 : 2), cy + 20, "Forward primer", { size, fill: "var(--ink)", anchor: "start" });
    label(names, 2 * cx - edge - (wide ? 26 : 2), cy - 8, "Reverse primer", { size, fill: "var(--ink)", anchor: "end" });
  }

  const goal = mutant ? el(extras, "g") : null;
  const goalText = goal
    ? label(goal, width / 2 + 16, 6, "Wanted base", { size, fill: "var(--ink)", anchor: "start" })
    : null;
  if (goal) {
    el(goal, "rect", { x: -width / 2, y: -26, width, height: 52, rx: 4, fill: "var(--ink)" });
    label(goal, 0, 8, "G", { size: letter, weight: 600, fill: "var(--on-fill)" });
  }
  const beads = mutant ? [bead(extras), bead(extras)] : [];

  /* How far each primer reaches, in bases. */
  const span = wide ? 9 : 5;
  const reach = wide ? 5 : 3;
  const forward = mutant ? [mark - reach, mark + reach] : [0, span - 1];
  const reverse = mutant ? [mark - reach, mark + reach] : [n - span, n - 1];
  const middle = mutant ? mark : (n - 1) / 2;
  const flat = wide ? 5.4 : 3.6;

  const twistAt = (i: number, amount: number) => {
    const d = Math.abs(i - middle) - flat;
    if (d <= 0) return 0;
    // One full turn every 10.5 base pairs, easing in from the flat window.
    const turned = (d * d) / (d + 1.6);
    return Math.sign(i - middle) * ((turned * 2 * Math.PI) / 10.5) * 1.5 * amount;
  };

  const closeUp = wide
    ? { x: mutant ? baseX(mark) - 60 : cx, z: mutant ? 1.4 : 1.55, drop: mutant ? 44 : 0 }
    : { x: cx, z: 1.3, drop: mutant ? 44 : 0 };

  return (q: number, raw: number) => {
    if (!show(root, 1 - ramp(q, 1.78, 1.85))) return;
    // Open close up on the readable bases, then draw back to the whole target.
    const wideShot = ease(q, 0.04, 0.66);
    const at = { x: cx + (closeUp.x - cx) * (1 - wideShot), y: cy };
    root.setAttribute("transform", place({ x: cx, y: cy + closeUp.drop * (1 - wideShot) }, zoom(closeUp.z, 1, wideShot), at));
    const over = Math.max(0, -raw);
    const twist = 1 - ease(q, 0.02, 0.42) + over * 0.9;
    const apart = ease(q, 0.34, 0.72) * 132;
    const arrive = [ease(q, 0.62, 0.94), ease(q, 0.68, 0.99)];
    const grow = ramp(q, 1.06, 1.46);
    // Bases added so far. A plasmid is copied all the way round.
    const made = [reverse, forward].map(
      ([from, to], group) =>
        grow * (mutant ? n - (to - from + 1) : group ? n - 1 - to : from),
    );
    const back01 = ease(q, 1.46, 1.96);
    const s0 = stage.copyLength / stage.seqWidth;
    const scale = zoom(1, s0, back01);
    const centre = [cy - apart, cy + apart];

    // Base by base.
    const solidTop = 1 - ease(q, 0.45, 0.8);
    for (let i = 0; i < n; i++) {
      const c = Math.cos(twistAt(i, twist));
      const lit = c > 0 ? ramp(c, 0.35, 0.8) : 0;
      for (let side = 0; side < 2; side++) {
        const t = templates[side][i];
        t.g.setAttribute(
          "transform",
          `translate(${r2(baseX(i))} ${r2(centre[side])}) scale(1 ${r2(c)})`,
        );
        t.text.setAttribute("opacity", String(r2(lit)));
        if (side === 0) {
          t.fill.setAttribute("opacity", String(r2(solidTop)));
          const over = solidTop > 0.5 ? "var(--on-fill)" : "var(--ink)";
          t.text.style.fill = over;
          t.frame?.setAttribute("stroke", over);
        }
      }

      for (let group = 0; group < 2; group++) {
        // Group 1 is the forward primer, growing right; group 0 the reverse,
        // growing left. Both extend from their own 3' end.
        const [from, to] = group ? forward : reverse;
        const steps = group ? n - 1 - to : from;
        const beyond = group ? i - to : from - i;
        const inPrimer = i >= from && i <= to;
        const behind = group ? i < from : i > to;
        const built = inPrimer
          ? arrive[group] > 0
            ? 1
            : 0
          : behind
            ? // Around a plasmid the new strand comes back to its own start.
              ramp(made[group] - steps - (group ? i : n - 1 - i), 0, 1)
            : ramp(made[group] - beyond + 1, 0, 1);
        const k = copies[group][i];
        const t = inPrimer ? arrive[group] : 1;
        if (show(k.g, built > 0 ? Math.min(built * 2, 1, t * 5) : 0)) {
          const slide = (1 - t) * (group ? -1 : 1) * stage.W * 0.4;
          const lift = (1 - t) * (group ? -36 : 36);
          k.g.setAttribute(
            "transform",
            `translate(${r2(baseX(i) + slide)} ${r2(centre[group] + lift)})`,
          );
        }
        // Bonds: between the templates while closed, then under each new pair.
        const mismatch = mutant && i === mark;
        const paired = Math.min(ramp(t, 0.96, 1), built);
        const closed = group === 0 ? (1 - ramp(apart, 0, 10)) * ramp(c, 0.7, 1) : 0;
        const bond = bonds[group][i];
        if (show(bond, q > 0.5 ? (mismatch ? 0 : paired) : closed)) {
          bond.setAttribute("transform", `translate(${r2(baseX(i))} ${r2(centre[group])})`);
        }
      }
    }

    // Template spines, split into the halves that pass behind and in front.
    for (let side = 0; side < 2; side++) {
      let front = "";
      let behind = "";
      let shade = "";
      let shaded = false;
      let previous = "";
      let mode = "";
      const last = n - 0.5;
      for (let x = -0.5; x <= last + 1e-6; x += 0.25) {
        const a = twistAt(x, twist);
        const y = centre[side] + (side ? 1 : -1) * A * Math.cos(a);
        const depth = (side ? -1 : 1) * Math.sin(a);
        const now = depth < -0.02 ? "b" : "f";
        const point = `${r2(baseX(x))} ${r2(y)} `;
        // The halves overlap by a step where they meet, so no seam shows.
        if (now === "f") front += (mode === "f" ? "" : `M${previous}`) + point;
        else behind += (mode === "b" ? "" : `M${previous}`) + point;
        if (mode && mode !== now) {
          if (now === "f") behind += point;
          else front += point;
        }
        previous = point;
        mode = now;
        // Clear a margin only where the strand really crosses over the other.
        const crossing = depth > 0.3;
        if (crossing) shade += (shaded ? "" : "M") + point;
        shaded = crossing;
      }
      const hollow = side ? 1 : 1 - solidTop;
      set(spines[side].backEdge, { d: behind || "M0 0" });
      set(spines[side].backCore, { d: behind || "M0 0", opacity: hollow });
      set(spines[side].halo, { d: shade || "M0 0" });
      spines[side].caps.forEach((cap, end) => {
        const x = end ? last : -0.5;
        const y = centre[side] + (side ? 1 : -1) * A * Math.cos(twistAt(x, twist));
        set(cap, { cx: baseX(x), cy: y });
      });
      set(spines[side].edge, { d: front || "M0 0" });
      set(spines[side].core, {
        d: front || "M0 0",
        opacity: hollow,
      });
    }

    // New strands.
    for (let group = 0; group < 2; group++) {
      const [from, to] = group ? forward : reverse;
      const dir = group ? 1 : -1;
      const start = group ? from : to;
      const primerEnd = group ? to : from;
      const lastBase = group ? n - 1 : 0;
      const t = arrive[group];
      if (!show(grown[group], t * 5)) {
        show(tails[group], 0);
        show(enzymes[group], 0);
        continue;
      }
      const slide = (1 - t) * -dir * stage.W * 0.4;
      const lift = (1 - t) * (group ? -36 : 36);
      const y = centre[group] - dir * A + lift;
      const steps = Math.abs(lastBase - primerEnd);
      const tip = primerEnd + dir * Math.min(steps, made[group]);
      const x0 = baseX(start) - (dir * width) / 2 + slide;
      const x1 = baseX(tip) + (dir * width) / 2 + slide;
      const barb = 22 * (1 - ramp(q, 1.4, 1.47));
      const wrapped = made[group] - steps;
      const closing = baseX(group ? 0 : n - 1) - (dir * width) / 2;
      const head = wrapped > 0.02 ? closing + dir * wrapped * pitch : x1;
      const point = `L${r2(head - dir * barb)} ${r2(y - dir * barb * 0.72)}`;
      set(grown[group], {
        d:
          `M${r2(x0)} ${r2(y)}H${r2(x1)}` +
          (wrapped > 0.02 ? `M${r2(closing)} ${r2(y)}H${r2(head)}` : "") +
          (barb > 0.5 ? point : ""),
      });
      // Restriction-site tails do not match the template, so they hang free.
      const tail = wide ? 74 : 40;
      if (show(tails[group], mutant ? 0 : t * 5)) {
        set(tails[group], {
          d: `M${r2(x0 - dir * 14)} ${r2(y - dir * 6)}l${-dir * tail * 0.9} ${-dir * tail * 0.42}`,
        });
      }
      const riding = Math.min(ramp(q, 1.0, 1.08), 1 - ramp(q, 1.38, 1.46));
      if (show(enzymes[group], riding)) {
        enzymes[group].setAttribute(
          "transform",
          `translate(${r2(head)} ${r2(centre[group])}) scale(${dir} 1)`,
        );
      }
    }

    // Everything recedes into the tube, each duplex to its own place in it.
    for (let group = 0; group < 2; group++) {
      const slot = stage.slots[group];
      const at = { x: cx, y: centre[group] };
      const goTo = {
        x: at.x + (slot.x - at.x) * back01,
        y: at.y + (slot.y - at.y) * back01,
      };
      const transform = back01 > 0 ? place(goTo, scale, at) : "";
      for (const set2 of [back, clamps, rungs, front]) {
        if (transform) set2[group].setAttribute("transform", transform);
        else set2[group].removeAttribute("transform");
      }
    }

    // Labels, strand ends and the mark.
    show(extras, 1 - ramp(q, 1.46, 1.54));
    show(names, Math.min(ramp(q, 0.9, 1), 1 - ramp(q, 1.02, 1.12)));
    for (const end of ends) {
      const i = end.dir < 0 ? -0.5 : n - 0.5;
      const y =
        centre[end.side] + (end.side ? 1 : -1) * A * Math.cos(twistAt(i, twist));
      set(end.node, {
        x: baseX(i) + end.dir * (wide ? 24 : 18),
        y: y + size * 0.35,
      });
    }
    if (goal && goalText) {
      const t = ease(q, 0.3, 0.92);
      const from = { x: baseX(mark), y: 111 };
      const to = { x: baseX(mark), y: cy + 132 - A / 2 };
      goal.setAttribute(
        "transform",
        `translate(${r2(from.x)} ${r2(from.y + (to.y - from.y) * t)})`,
      );
      show(goal, 1 - ramp(q, 0.9, 0.95));
      show(goalText, 1 - ramp(q, 0.1, 0.3));
      const top = { x: baseX(mark), y: centre[0] - A - (1 - ease(q, 0.3, 0.6)) * 22 };
      const swap = ease(q, 0.6, 0.98);
      // From the base to change, to the changed base in each primer.
      beads[0](top.x, top.y + (centre[1] - A - 2 - top.y) * swap, 1, 1);
      beads[1](top.x, centre[0] + A + 2, 1, ramp(q, 0.92, 1));
    }
  };
}
