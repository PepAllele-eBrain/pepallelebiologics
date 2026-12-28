import { useRef, useState, type ReactNode } from "react";
import Molecule, { type Allele } from "./about/Molecule";
import { useTouchDrags } from "../lib/drag";
import { useInView } from "../lib/hooks";

type Part = "chain" | "branch";

export default function AboutUs() {
  const figure = useRef<HTMLDivElement>(null);
  const active = useInView(figure);
  useTouchDrags(figure);
  const [part, setPart] = useState<Part | null>(null);
  const [allele, setAllele] = useState<Allele>("a");
  const swap = () => {
    setPart("branch");
    setAllele((now) => (now === "a" ? "b" : "a"));
  };

  /* The two halves of the name are controls for the drawing beside them. */
  const word = (which: Part, children: ReactNode) => (
    <button
      type="button"
      aria-pressed={part === which}
      onClick={() => {
        if (which === "branch") swap();
        else setPart((now) => (now === "chain" ? null : "chain"));
      }}
      className={`press rounded-lg px-2 leading-[1.2] font-semibold transition-colors duration-150 ${
        part === which ? "bg-fill text-on-fill" : "bg-surface text-ink hover:bg-line"
      }`}
    >
      {children}
    </button>
  );

  return (
    <section id="about" data-tone="light" className="section">
      <div className="wrap grid items-center gap-x-16 gap-y-12 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <h2 className="title">About us</h2>
          <p className="mt-8 text-[clamp(1.5rem,2.7vw,2.125rem)] leading-[1.38] font-medium tracking-[-0.02em] text-pretty">
            At Pep Allele Biologics, {word("chain", "Pep")} reflects peptides and{" "}
            {word("branch", "Allele")} represents genetic diversity, together
            symbolizing our mission to decode life at the molecular level.
          </p>
          <div className="mt-10 grid gap-x-10 gap-y-5 text-ink-2 sm:grid-cols-2">
            <p>
              We simplify complex biology through bioinformatics, molecular
              biology, and biophysical insights, empowering the next generation
              to explore DNA, RNA, and protein science with confidence.
            </p>
            <p>
              Founded by IIT Bombay researchers, our team blends academic
              expertise and real-world experience to make biology data-driven,
              accessible, and inspiring.
            </p>
          </div>
        </div>

        <div ref={figure} className="lg:col-span-5">
          <div className="mx-auto h-[min(34rem,120vw)] max-w-sm">
            <Molecule active={active} allele={allele} part={part} onSwap={swap} />
          </div>
          <p className="small mt-4 text-center text-ink-3">
            Pull any part of our logo. Tap the branch to swap its allele.
          </p>
        </div>
      </div>
    </section>
  );
}
