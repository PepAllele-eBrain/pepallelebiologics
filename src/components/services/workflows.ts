export type WorkflowId = "cloning" | "mutagenesis";

export type Step = { title: string; text: string };

export const WORKFLOW_OPTIONS = [
  { value: "cloning", label: "Gene cloning" },
  { value: "mutagenesis", label: "Site-directed mutagenesis" },
] as const satisfies readonly { value: WorkflowId; label: string }[];

export const STEPS: Record<WorkflowId, readonly Step[]> = {
  cloning: [
    {
      title: "Submit your sequence",
      text: "Client submits the gene sequence or target region.",
    },
    {
      title: "Primer designing, by our experts",
      text: "We design optimized primers based on your target and polymerase.",
    },
    {
      title: "Reaction setup guidance",
      text: "We guide on PCR mix preparation and polymerase-specific conditions.",
    },
    {
      title: "Gel run and product validation",
      text: "Step-by-step consultation for running and interpreting gels.",
    },
    {
      title: "Restriction digestion and ligation",
      text: "Enzyme selection, digestion setup, and ligation optimization support.",
    },
    {
      title: "Transformation and colony screening",
      text: "Advice for transformation efficiency and screening of positive clones.",
    },
    {
      title: "Sequencing and analysis",
      text: "Interpretation of sequencing results and confirmation of correct inserts.",
    },
    {
      title: "Expert support throughout",
      text: "Continuous consulting to minimize troubleshooting and maximize success.",
    },
  ],
  mutagenesis: [
    {
      title: "Submit your mutation goal",
      text: "Client submits the wild-type sequence and specifies the desired mutation (substitution, insertion, or deletion).",
    },
    {
      title: "Mutagenic primer design, by our experts",
      text: "We design and optimize mutagenic primers for high efficiency and specificity, tailored to your method (e.g., PCR-based, Kunkel).",
    },
    {
      title: "Reaction setup and PCR cycling guidance",
      text: "We provide a customized protocol for your mutagenesis kit or polymerase, including critical cycling conditions.",
    },
    {
      title: "Template digestion and product validation",
      text: "Step-by-step guidance on digesting the parental template and validating the PCR product.",
    },
    {
      title: "Transformation and colony selection",
      text: "Advice on efficient transformation of the mutated plasmid and strategies for selecting successful clones.",
    },
    {
      title: "Sequencing and mutant verification",
      text: "We assist in interpreting sequencing chromatograms to conclusively confirm the presence of your mutation and rule out unwanted changes.",
    },
  ],
};

export const STANDING_NOTE: Step = {
  title: "Expert support throughout",
  text: "Continuous consulting from design to validation to ensure a smooth process and rapid troubleshooting.",
};

/**
 * Both workflows are cuts of one film. These map a position in the workflow
 * (0 to steps - 1) to a position in the film, whose reels are: 0 sequence,
 * 1 primers, 2 tube, 3 gel, 4 ligation, 5 plate, 6 chromatogram, 7 overview.
 */
export function filmAt(workflow: WorkflowId, p: number) {
  if (workflow === "cloning") return p;
  // Mutagenesis has no ligation: the plasmid goes from gel straight to cells.
  if (p <= 3) return p;
  if (p <= 3.4) return 3 + ((p - 3) / 0.4) * 0.6;
  if (p <= 4) return 4.2 + ((p - 3.4) / 0.6) * 0.8;
  return p + 1;
}

/** The step in the other workflow that shows the same moment. */
export function matchingStep(to: WorkflowId, step: number) {
  if (to === "mutagenesis") return [0, 1, 2, 3, 4, 4, 5, 5][step];
  return [0, 1, 2, 3, 5, 6][step];
}
