import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import BaseWheel from "./hero/BaseWheel";
import Helix from "./hero/Helix";
import Residue from "./hero/Residue";
import { PEPTIDE, WILD_TYPE, residueName, translate, type Base } from "../lib/genetics";
import { SPRING, clamp, useSpring } from "../lib/spring";

const CODONS = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const spell = (dna: readonly Base[], i: number) => dna.slice(i * 3, i * 3 + 3);
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

function describe(dna: readonly Base[], codon: number, touched: boolean) {
  const before = spell(WILD_TYPE, codon).join("");
  const after = spell(dna, codon).join("");
  const was = residueName(PEPTIDE[codon]);
  const letter = translate(spell(dna, codon));
  if (before === after) {
    return touched
      ? `${after} spells ${was}, the ${PEPTIDE[codon]} in our name.`
      : "Our name spells a peptide. Each letter is an amino acid, written in three DNA bases. Turn a wheel to change one.";
  }
  const stop = CODONS.findIndex((i) => translate(spell(dna, i)) === "*");
  if (stop !== -1 && stop < codon) {
    return `${before} became ${after}, but the peptide already ends at the stop signal before it.`;
  }
  if (letter === "*") {
    return codon === 0
      ? `${after} is a stop signal, so the peptide ends before it begins.`
      : `${after} is a stop signal. The peptide ends after ${codon} amino acid${codon > 1 ? "s" : ""}.`;
  }
  if (letter === PEPTIDE[codon]) {
    return `${before} became ${after}, which still spells ${was}. The gene changed and the peptide did not.`;
  }
  return `${before} became ${after}, so ${was} became ${residueName(letter)}. A new allele, a different peptide.`;
}

export default function Hero() {
  const [dna, setDna] = useState<readonly Base[]>(WILD_TYPE);
  const [codon, setCodon] = useState(3);
  const [touched, setTouched] = useState(false);
  const [span, setSpan] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const wheels = useRef<HTMLDivElement>(null);
  const columns = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    const el = strip.current!;
    const observer = new ResizeObserver(() => setSpan(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // The wheels travel to sit exactly over the codon they edit.
  const column = span / 9;
  const wheelWidth = Math.max(column, 132);
  const home = clamp(
    column * (codon + 0.5) - wheelWidth / 2,
    0,
    Math.max(0, span - wheelWidth),
  );
  /* Bases the wheels would cut in half step aside completely. */
  const covered = (n: number) => {
    const x = ((n + 0.5) * span) / 27;
    return x > home - 9 && x < home + wheelWidth + 9;
  };
  const slide = useSpring(
    0,
    (x) => {
      if (wheels.current) wheels.current.style.transform = `translateX(${x}px)`;
    },
    SPRING.move,
  );
  const placed = useRef(0);
  useEffect(() => {
    if (!span) return;
    if (placed.current === span) slide.to(home);
    else slide.set(home); // resized: stay attached, do not animate
    placed.current = span;
  }, [home, span, slide]);

  const residues = useMemo(() => CODONS.map((i) => translate(spell(dna, i))), [dna]);
  const stop = residues.indexOf("*");
  const changed = dna.some((base, i) => base !== WILD_TYPE[i]);

  const choose = (next: number) => {
    setCodon(next);
    setTouched(true);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = clamp(codon + step, 0, 8);
    choose(next);
    columns.current[next]?.focus();
  };

  return (
    <section
      id="top"
      data-tone="dark"
      className="flex min-h-svh flex-col justify-between gap-8 overflow-hidden pt-28 pb-8"
    >
      <div className="wrap relative flex flex-col gap-7">
        <h1 className="display !text-[clamp(2.375rem,5vw,4rem)]">
          Pep Allele Biologics
          <span className="block text-ink-3 lg:whitespace-nowrap">
            Skills that shape the future of biotech
          </span>
        </h1>
        <div className="flex flex-wrap gap-3 lg:absolute lg:top-2 lg:right-[clamp(1.25rem,4vw,2.5rem)]">
          <a href="#courses" className="btn">
            See the courses
          </a>
          <a href="#services" className="btn btn-quiet">
            Our services
          </a>
        </div>
      </div>

      <div>
        <div className="h-[clamp(6rem,min(21svh,30vw),13rem)]">
          <Helix dna={dna} codon={codon} span={span} />
        </div>

        <div className="wrap">
          <div ref={strip} className="relative">
            <div
              role="radiogroup"
              aria-label="The nine amino acids of PEPALLELE"
              onKeyDown={onKeyDown}
              className="grid grid-cols-9"
            >
              {CODONS.map((i) => {
                const bases = spell(dna, i);
                const selected = i === codon;
                const lost = stop !== -1 && i >= stop;
                return (
                  <button
                    key={i}
                    ref={(el) => {
                      columns.current[i] = el;
                    }}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    tabIndex={selected ? 0 : -1}
                    aria-label={`${residues[i] === "*" ? "Stop" : `${residues[i]}, ${residueName(residues[i])}`}, spelled ${bases.join(" ")}${lost && residues[i] !== "*" ? ", not made" : ""}`}
                    onClick={() => choose(i)}
                    className="group rounded-2xl"
                  >
                    <span
                      aria-hidden="true"
                      className={`grid h-32 grid-cols-3 items-center text-[clamp(0.625rem,1.5vw,1.125rem)] leading-none font-medium transition-opacity duration-200 ${selected ? "opacity-0" : "text-ink-3 group-hover:text-ink"}`}
                    >
                      {bases.map((base, n) => (
                        <span
                          key={n}
                          className={`transition-opacity duration-200 ${covered(i * 3 + n) ? "opacity-0" : ""}`}
                        >
                          {base}
                        </span>
                      ))}
                    </span>
                    <Residue
                      letter={residues[i]}
                      original={PEPTIDE[i]}
                      selected={selected}
                      lost={lost}
                    />
                  </button>
                );
              })}
            </div>

            <div
              ref={wheels}
              role="group"
              aria-label={`Bases of codon ${codon + 1}`}
              style={{ width: wheelWidth }}
              className="absolute top-0 left-0 h-32 bg-bg will-change-transform"
            >
              <div className="flex h-full gap-1 rounded-2xl bg-surface p-1">
                {[0, 1, 2].map((n) => (
                  <BaseWheel
                    key={n}
                    codon={codon}
                    base={dna[codon * 3 + n]}
                    label={`Base ${n + 1} of 3`}
                    onBase={(base) => {
                      setTouched(true);
                      setDna((now) =>
                        now.map((old, i) => (i === codon * 3 + n ? base : old)),
                      );
                    }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="mt-5 flex min-h-[8.5rem] flex-col items-start justify-between gap-3 sm:min-h-12 sm:flex-row sm:items-center">
            <p aria-live="polite" className="max-w-[44rem] text-ink-2">
              {capital(describe(dna, codon, touched))}
            </p>
            <button
              type="button"
              onClick={() => {
                // This button is about to disappear, so hand focus on first.
                columns.current[codon]?.focus({ preventScroll: true });
                setDna(WILD_TYPE);
                setTouched(false);
              }}
              disabled={!changed}
              className={`btn btn-quiet shrink-0 transition-opacity ${changed ? "" : "invisible opacity-0"}`}
            >
              Restore the name
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
