/** The standard genetic code, reading the coding DNA strand. */
export type Base = "T" | "C" | "A" | "G";
export const BASES: readonly Base[] = ["T", "C", "A", "G"];

// Codons in T, C, A, G order for positions 1, 2 and 3. "*" is a stop.
const TABLE = "FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG";

const NAMES: Record<string, string> = {
  A: "alanine",
  C: "cysteine",
  D: "aspartate",
  E: "glutamate",
  F: "phenylalanine",
  G: "glycine",
  H: "histidine",
  I: "isoleucine",
  K: "lysine",
  L: "leucine",
  M: "methionine",
  N: "asparagine",
  P: "proline",
  Q: "glutamine",
  R: "arginine",
  S: "serine",
  T: "threonine",
  V: "valine",
  W: "tryptophan",
  Y: "tyrosine",
};

export const COMPLEMENT: Record<Base, Base> = { A: "T", T: "A", G: "C", C: "G" };

export function translate(codon: readonly Base[]): string {
  const [a, b, c] = codon.map((base) => BASES.indexOf(base));
  return TABLE[a * 16 + b * 4 + c];
}

export const residueName = (letter: string) => NAMES[letter] ?? "stop";

/** PEPALLELE, written as DNA. */
export const WILD_TYPE = [..."CCGGAACCGGCGCTGCTGGAACTGGAA"] as Base[];
export const PEPTIDE = "PEPALLELE";
