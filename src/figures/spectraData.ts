/**
 * Illustrative spectra for a helical protein of about 18.8 kDa and a
 * biosimilar of it. Positions follow the physics of each technique; heights
 * and the small differences are drawn, not measured.
 *
 * Every trace is a height above its baseline in viewBox units, sampled at the
 * same N points so any one can morph into any other.
 */
export const N = 640;
export const X0 = 28;
export const X1 = 440;

type Peak = readonly [centre: number, height: number, width: number];
export type Technique = {
  name: string;
  /** Axis value at the left and right edges. */
  from: number;
  to: number;
  unit: string;
  ticks: readonly number[];
  /** Height of the baseline above the bottom of the plot. */
  base: number;
  reference: Float64Array;
  biosimilar: Float64Array;
};

const gauss = (x: number, [c, h, w]: Peak) => h * Math.exp(-0.5 * ((x - c) / w) ** 2);
const lorentz = (x: number, [c, h, w]: Peak) => h / (1 + ((x - c) / w) ** 2);

function trace(
  from: number,
  to: number,
  peaks: readonly Peak[],
  shape: (x: number, peak: Peak) => number,
  top: number,
) {
  const out = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const x = from + ((to - from) * i) / (N - 1);
    for (const p of peaks) out[i] += shape(x, p);
  }
  const max = out.reduce((a, b) => Math.max(a, b), 0);
  return out.map((v) => (v * top) / max);
}

/** Nudge chosen peaks: index, height factor, shift. */
const vary = (
  peaks: readonly Peak[],
  changes: Record<number, readonly [scale: number, shift: number]>,
): Peak[] =>
  peaks.map(([c, h, w], i) => {
    const [scale, shift] = changes[i] ?? [1, 0];
    return [c + shift, h * scale, w];
  });

/* Proton shifts: amide and aromatic, then alpha, then aliphatic and methyl. */
const NMR: Peak[] = [
  [9.6, 16, 0.03], [9.15, 24, 0.035], [8.8, 34, 0.04], [8.45, 46, 0.05],
  [8.2, 60, 0.05], [7.95, 52, 0.05], [7.6, 40, 0.05], [7.25, 58, 0.04],
  [7.05, 50, 0.04], [6.75, 34, 0.035], [5.2, 14, 0.04], [4.35, 52, 0.05],
  [4.1, 60, 0.045], [3.85, 44, 0.05], [3.55, 30, 0.04], [3.1, 34, 0.05],
  [2.75, 28, 0.04], [2.3, 50, 0.05], [2.0, 66, 0.05], [1.65, 74, 0.05],
  [1.35, 62, 0.04], [1.15, 58, 0.035], [0.9, 104, 0.05], [0.65, 40, 0.04],
];
const NMR2 = vary(NMR, {
  2: [0.6, 0.04], 5: [1.35, 0], 9: [1, -0.06], 12: [0.74, 0],
  17: [1.3, 0], 20: [0.7, -0.02], 23: [0.55, 0.02],
});

/* Mean residue ellipticity of an alpha helix. */
const CD: Peak[] = [[191.5, 78, 5.2], [207.8, -41, 4.6], [222.1, -41, 6.7]];
const CD2: Peak[] = [[191.5, 71, 5.4], [207.8, -37, 4.7], [222.1, -34, 6.7]];

const FTIR: Peak[] = [
  [1652, 100, 15], [1630, 26, 12], [1680, 18, 12], [1547, 66, 17], [1515, 14, 7],
  [1455, 20, 11], [1395, 18, 14], [1300, 7, 16], [1240, 8, 14],
];
const FTIR2 = vary(FTIR, { 1: [1.75, 0], 2: [0.5, 0], 3: [0.93, 0], 5: [1.5, 0], 6: [0.7, 0] });

/* Electrospray: each peak is the same mass carrying one more proton. */
const MASS = 18800;
const PROTON = 1.00728;
const envelope = (centre: number, spread: number): Peak[] =>
  Array.from({ length: 13 }, (_, i) => {
    const z = 8 + i;
    return [(MASS + z * PROTON) / z, 100 * Math.exp(-0.5 * ((z - centre) / spread) ** 2), 5.5];
  });

const CD_TOP = 50;
const TOP = 96;

export const TECHNIQUES: readonly Technique[] = [
  {
    name: "NMR",
    from: 11, to: -3, unit: "ppm", ticks: [10, 8, 6, 4, 2, 0], base: 30,
    reference: trace(11, -3, NMR, lorentz, TOP),
    biosimilar: trace(11, -3, NMR2, lorentz, TOP),
  },
  {
    name: "Circular dichroism",
    from: 185, to: 262, unit: "nm", ticks: [190, 200, 210, 220, 230, 240], base: 73,
    reference: trace(185, 262, CD, gauss, CD_TOP),
    biosimilar: trace(185, 262, CD2, gauss, CD_TOP * 0.92),
  },
  {
    name: "FTIR",
    from: 1780, to: 1000, unit: "cm⁻¹", ticks: [1700, 1500, 1300, 1100], base: 30,
    reference: trace(1780, 1000, FTIR, gauss, TOP),
    biosimilar: trace(1780, 1000, FTIR2, gauss, TOP * 0.97),
  },
  {
    name: "Mass spectrometry",
    from: 880, to: 2900, unit: "m/z", ticks: [1000, 1400, 1800, 2200, 2600], base: 30,
    reference: trace(880, 2900, envelope(13.2, 2.1), gauss, TOP),
    biosimilar: trace(880, 2900, envelope(12.6, 2.05), gauss, TOP * 0.94),
  },
];
