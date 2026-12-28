import { type ReactNode } from "react";
import Workflow from "./services/Workflow";

const SOLUTIONS: readonly { subject: string; shown?: ReactNode }[] = [
  { subject: "Gene cloning in standard or custom vectors" },
  { subject: "Vector design for transient and stable expression" },
  { subject: "Site-directed mutagenesis" },
  {
    subject: "Protein expression and purification (E. coli, yeast, mammalian)",
    shown: (
      <>
        Protein expression and purification (<i className="whitespace-nowrap">E. coli</i>, yeast, mammalian)
      </>
    ),
  },
  { subject: "Assay development and optimization" },
  { subject: "Advisory support to optimize workflows and experimental methods" },
];

export default function Services({ onAsk }: { onAsk?: (subject: string) => void }) {
  return (
    <section id="services" data-tone="dark" className="section overflow-x-clip">
      <div className="wrap">
        <h2 className="title">Our services</h2>
        <p className="lede mt-5 max-w-[44rem] text-ink-2">
          We provide end-to-end scientific solutions that help startups, biotech firms, and
          researchers move faster from idea to innovation.
        </p>

        <div className="mt-16 lg:mt-24">
          <h3 className="heading">Molecular Biology Solutions</h3>
          <ul className="mt-6 grid lg:mt-8 lg:grid-cols-2 lg:gap-x-12">
            {SOLUTIONS.map(({ subject, shown }) => (
              <li key={subject} className="border-t border-line">
                <button
                  type="button"
                  onClick={() => onAsk?.(subject)}
                  className="press group flex h-full min-h-18 w-full items-center justify-between gap-6 py-5 text-left text-[1.1875rem] leading-snug tracking-[-0.012em] lg:min-h-24 lg:text-[1.375rem]"
                >
                  <span className="text-pretty">{shown ?? subject}</span>
                  <span className="shrink-0 border-b border-mute text-[1.0625rem] text-ink-2 group-hover:border-ink group-hover:text-ink group-active:border-ink group-active:text-ink">
                    Ask
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-20 lg:mt-32">
          <Workflow />
        </div>
      </div>
    </section>
  );
}
