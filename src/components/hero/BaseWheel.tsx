import { useEffect, useRef, type KeyboardEvent } from "react";
import { useDrag } from "../../lib/drag";
import { BASES, type Base } from "../../lib/genetics";
import { SPRING, clamp, project, useSpring } from "../../lib/spring";

const NAMES: Record<Base, string> = {
  A: "adenine",
  C: "cytosine",
  G: "guanine",
  T: "thymine",
};
/* Each base appears twice so the wheel can wrap without a visible seam. */
const FACES = [0, 1, 2, 3, 4, 5, 6, 7];
const ROW = 42;

const mod = (n: number, m: number) => ((n % m) + m) % m;
const baseAt = (value: number) => BASES[mod(Math.round(value), 4)];

type Props = {
  base: Base;
  /** Which codon the wheel is editing. A change here releases any throw. */
  codon: number;
  label: string;
  onBase: (base: Base) => void;
};

/** An endless wheel of four bases. Drag, flick, tap a neighbour or use arrows. */
export default function BaseWheel({ base, codon, label, onBase }: Props) {
  const faces = useRef<(HTMLSpanElement | null)[]>([]);
  const driving = useRef(false);
  const reported = useRef(base);
  const editing = useRef(codon);
  const grabbed = useRef(0);

  const spring = useSpring(BASES.indexOf(base), (value) => {
    FACES.forEach((face) => {
      const el = faces.current[face];
      if (!el) return;
      const offset = mod(face - value + 4, 8) - 4;
      const distance = Math.abs(offset);
      const angle = clamp(offset * 38, -90, 90);
      el.style.transform = `translateY(${Math.sin((angle * Math.PI) / 180) * ROW * 1.45}px) scaleY(${Math.cos((angle * Math.PI) / 180)})`;
      el.style.opacity = String(clamp(1 - distance * 0.62, 0, 1));
    });
    const now = baseAt(value);
    if (driving.current && now !== reported.current) {
      reported.current = now;
      onBase(now);
    }
  });

  // Follow changes that did not come from this wheel (new codon, restore).
  useEffect(() => {
    if (editing.current !== codon) {
      editing.current = codon;
      driving.current = false;
    }
    if (driving.current && reported.current === base) return;
    driving.current = false;
    reported.current = base;
    if (baseAt(spring.target) === base) return;
    const from = Math.round(spring.value);
    let step = mod(BASES.indexOf(base) - from, 4);
    if (step > 2) step -= 4;
    spring.to(from + step, { config: SPRING.ui });
  }, [base, codon, spring]);

  const turn = (steps: number) => {
    driving.current = true;
    spring.to(Math.round(spring.target) + steps, { config: SPRING.ui });
  };

  const drag = useDrag({
    axis: "y",
    threshold: 4,
    onPress: () => {
      spring.stop();
      grabbed.current = spring.value;
    },
    onStart: () => {
      driving.current = true;
    },
    onMove: ({ dy }) => spring.set(grabbed.current - dy / ROW),
    onEnd: ({ vy }) => {
      const throwBy = clamp(project(-vy, 0.996) / ROW, -9, 9);
      spring.to(Math.round(spring.value + throwBy), {
        velocity: -vy / ROW,
        config: Math.abs(vy) > 200 ? SPRING.flick : SPRING.ui,
      });
    },
    onCancel: () => spring.to(Math.round(spring.value)),
    onTap: ({ y }) => {
      const box = root.current?.getBoundingClientRect();
      const fromCentre = box ? y - (box.top + box.height / 2) : 0;
      const step = Math.abs(fromCentre) < ROW / 2 ? 0 : Math.sign(fromCentre);
      driving.current = true;
      spring.to(Math.round(spring.value) + step, { config: SPRING.ui });
    },
  });
  const root = useRef<HTMLDivElement>(null);

  const onKeyDown = (event: KeyboardEvent) => {
    const steps = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!steps) return;
    event.preventDefault();
    turn(steps);
  };

  return (
    <div
      ref={root}
      role="spinbutton"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={1}
      aria-valuemax={4}
      aria-valuenow={BASES.indexOf(base) + 1}
      aria-valuetext={NAMES[base]}
      onKeyDown={onKeyDown}
      {...drag}
      className="grab relative h-full flex-1 touch-none overflow-hidden rounded-xl select-none"
    >
      {FACES.map((face) => (
        <span
          key={face}
          ref={(el) => {
            faces.current[face] = el;
          }}
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-center text-[1.75rem] leading-none font-semibold will-change-transform"
        >
          {BASES[face % 4]}
        </span>
      ))}
    </div>
  );
}
