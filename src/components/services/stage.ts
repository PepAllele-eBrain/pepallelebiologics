import { COMPLEMENT, WILD_TYPE, type Base } from "../../lib/genetics";
import { scatter } from "./svg";

/**
 * Shared geometry for one version of the film. Every reel draws from this, so
 * an object leaves one scene at exactly the place it enters the next.
 */
export type Stage = ReturnType<typeof createStage>;

export const HEIGHT = 560;

export function createStage(wide: boolean, mutant: boolean) {
  const W = wide ? 1200 : 560;
  const cx = W / 2;
  const cy = HEIGHT / 2;

  // The narrow stage shows the last five codons of the same sequence.
  const seq: Base[] = wide ? [...WILD_TYPE] : WILD_TYPE.slice(12);
  const mark = wide ? 19 : 7;
  const pitch = wide ? 40 : 33;
  const seqWidth = seq.length * pitch;
  const baseX = (i: number) => cx + (i - (seq.length - 1) / 2) * pitch;
  const pair = seq.map((b) => COMPLEMENT[b]);
  /** What the finished molecule reads: the mutant carries one changed base. */
  const product = seq.map((b, i) => (mutant && i === mark ? "G" : b)) as Base[];
  const productPair = product.map((b) => COMPLEMENT[b]);

  /* Tube */
  const tube = { top: 106, shoulder: 268, tip: 520, half: 112, tipHalf: 30 };
  const tubeHalf = (y: number) =>
    y <= tube.shoulder
      ? tube.half
      : tube.half +
        ((tube.tipHalf - tube.half) * (y - tube.shoulder)) /
          (tube.tip - 24 - tube.shoulder);
  const copyLength = mutant ? 40 : 46;
  const slots: { x: number; y: number; turn: number }[] = [];
  for (let y = 478, row = 0; slots.length < 24 && y > 236; y -= mutant ? 45 : 29, row++) {
    const room = 2 * (tubeHalf(y) - 10);
    const n = Math.max(1, Math.floor(room / (copyLength + 9)));
    for (let i = 0; i < n; i++) {
      const spread = room / n;
      slots.push({
        x: cx + (i - (n - 1) / 2) * spread + (scatter(row * 9 + i) - 0.5) * 5,
        y: y + (scatter(row * 5 + i + 40) - 0.5) * 6,
        turn: (scatter(row * 7 + i + 80) - 0.5) * 34,
      });
    }
  }

  /* Gel */
  const lanes: { kind: "ladder" | "product" | "digest" | "empty" }[] = mutant
    ? [
        { kind: "ladder" },
        { kind: "digest" },
        { kind: "product" },
        ...(wide ? ([{ kind: "product" }, { kind: "product" }] as const) : []),
      ]
    : [
        { kind: "ladder" },
        { kind: "product" },
        { kind: "product" },
        ...(wide ? ([{ kind: "product" }, { kind: "product" }] as const) : []),
        { kind: "empty" },
      ];
  const gel = {
    x: wide ? 90 : 16,
    y: 52,
    w: wide ? 1020 : 528,
    h: 476,
    wellY: 84,
    runY: 312,
  };
  const inset = wide ? 44 : 26;
  const lanePitch = (gel.w - inset) / lanes.length;
  const laneX = (i: number) => gel.x + inset * 0.75 + lanePitch * (i + 0.5);
  const bandWidth = Math.min(wide ? 124 : 104, lanePitch * 0.72);
  const products = lanes.flatMap((l, i) => (l.kind === "product" ? [i] : []));
  const focusLane = products.reduce((a, b) =>
    Math.abs(laneX(b) - cx) < Math.abs(laneX(a) - cx) ? b : a,
  );

  /* Plasmid */
  const ring = wide
    ? { x: cx, y: 470, R: 300, T: 70, insert: 350, overhang: 84, hover: 84 }
    : { x: cx, y: 332, R: 196, T: 54, insert: 214, overhang: 64, hover: 66 };

  /* Plate */
  const plate = wide
    ? { x: cx, y: 262, rx: 520, ry: 218 }
    : { x: cx, y: 290, rx: 262, ry: 206 };
  const pick = wide ? { x: cx + 128, y: 236 } : { x: cx + 58, y: 250 };

  return {
    wide,
    mutant,
    W,
    H: HEIGHT,
    cx,
    cy,
    seq,
    pair,
    product,
    productPair,
    mark,
    pitch,
    seqWidth,
    baseX,
    /** Distance of the marked base from the middle of the sequence. */
    markOffset: baseX(mark) - cx,
    /** Body text size in viewBox units, tuned to stay legible when scaled. */
    text: wide ? 17 : 19,
    tube,
    tubeHalf,
    slots,
    copyLength,
    lanes,
    gel,
    lanePitch,
    laneX,
    bandWidth,
    products,
    focusLane,
    ring,
    plate,
    pick,
  };
}

/** The camera pans down from the tube to the gel. */
export const PAN = { from: 2.04, to: 2.42, distance: 620 };
