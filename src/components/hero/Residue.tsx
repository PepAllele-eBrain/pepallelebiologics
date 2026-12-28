import { useEffect, useRef } from "react";
import { SPRING, clamp, useSpring } from "../../lib/spring";

type Props = {
  letter: string;
  original: string;
  selected: boolean;
  /** Beyond a stop signal, so never made. */
  lost: boolean;
};

/**
 * One amino acid of the name. Solid when it matches the original, outlined
 * once the gene has changed it, and faint when a stop signal cuts it off.
 */
export default function Residue({ letter, original, selected, lost }: Props) {
  const el = useRef<HTMLSpanElement>(null);
  const shown = useRef(letter);
  const spring = useSpring(
    1,
    (v) => {
      if (!el.current) return;
      el.current.style.transform = `translateY(${(1 - v) * 0.28}em) scaleY(${0.55 + 0.45 * v})`;
      el.current.style.opacity = String(clamp(v * 1.4, 0, 1));
    },
    SPRING.flick,
  );

  useEffect(() => {
    if (shown.current === letter) return;
    shown.current = letter;
    spring.set(0);
    spring.to(1, { config: SPRING.flick });
  }, [letter, spring]);

  const stop = letter === "*";
  const mutated = !stop && letter !== original;
  return (
    <span aria-hidden="true" className="block">
      <span
        ref={el}
        className={`flex h-[1.02em] items-center justify-center text-[clamp(2.375rem,min(11vw,17svh),9rem)] leading-none font-semibold tracking-[-0.04em] ${
          lost ? "text-line" : selected ? "text-ink" : "text-ink-3 group-hover:text-ink-2"
        } ${mutated ? "outlined" : ""}`}
      >
        {stop ? (
          <span className="block size-[0.34em] bg-ink" />
        ) : (
          letter
        )}
      </span>
    </span>
  );
}
