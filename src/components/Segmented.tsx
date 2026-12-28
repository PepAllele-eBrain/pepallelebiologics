import { useEffect, useId, useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { useDrag } from "../lib/drag";
import { SPRING, clamp, lerp, project, rubberband, useSpring } from "../lib/spring";

type Props<T extends string> = {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
};

type Stop = { left: number; right: number; mid: number };

const PAD = 4;

/** Where a pixel position sits between stops, as a fractional index. */
function toIndex(stops: Stop[], x: number) {
  for (let i = 1; i < stops.length; i++) {
    if (x <= stops[i].mid || i === stops.length - 1) {
      return i - 1 + (x - stops[i - 1].mid) / (stops[i].mid - stops[i - 1].mid);
    }
  }
  return 0;
}

function midAt(stops: Stop[], index: number) {
  const i = clamp(Math.floor(index), 0, Math.max(0, stops.length - 2));
  return lerp(stops[i].mid, (stops[i + 1] ?? stops[i]).mid, index - i);
}

/**
 * Segmented control with a thumb that can be dragged, thrown and caught.
 * The selected layer is a second copy of the labels, clipped to the thumb, so
 * the text inverts exactly at the thumb's edge while it moves.
 */
export default function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: Props<T>) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const lit = useRef<HTMLDivElement>(null);
  const stops = useRef<Stop[]>([]);
  const grabbed = useRef(0);
  const selected = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );

  const paint = () => {
    const s = stops.current;
    const el = root.current;
    if (!lit.current || !el || !s.length) return;
    const max = s.length - 1;
    const v = thumb.value;
    const i = clamp(Math.floor(v), 0, Math.max(0, max - 1));
    const a = s[i];
    const b = s[i + 1] ?? a;
    // Past either end the thumb presses against the wall instead of leaving.
    const t = clamp(v - i, 0, 1);
    const push = v < 0 ? v : v > max ? v - max : 0;
    const squeeze = press.value * 2;
    const left = lerp(a.left, b.left, t) + Math.max(0, push) * 60 + squeeze;
    const right = lerp(a.right, b.right, t) + Math.min(0, push) * 60 - squeeze;
    lit.current.style.clipPath = `inset(${PAD + squeeze}px ${el.clientWidth - right}px ${PAD + squeeze}px ${left}px round 999px)`;
  };
  const thumb = useSpring(selected, paint);
  const press = useSpring(0, paint, { damping: 1, response: 0.2 });

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => {
      stops.current = [...el.querySelectorAll<HTMLElement>("[role=radio]")].map((b) => ({
        left: b.offsetLeft,
        right: b.offsetLeft + b.offsetWidth,
        mid: b.offsetLeft + b.offsetWidth / 2,
      }));
      thumb.onChange(thumb.value);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    for (const child of el.children) observer.observe(child);
    return () => observer.disconnect();
  }, [options, thumb]);

  useEffect(() => {
    if (thumb.target !== selected) thumb.to(selected, { config: SPRING.ui });
  }, [selected, thumb]);

  const choose = (index: number) => {
    if (index !== selected) onChange(options[index].value);
  };

  const dragTo = (dx: number) => {
    const s = stops.current;
    const min = s[0].mid;
    const max = s[s.length - 1].mid;
    const x = grabbed.current + dx;
    const over = x < min ? x - min : x > max ? x - max : 0;
    // A fraction of a segment, eased by resistance.
    const past = rubberband(over, 120) / 240;
    thumb.set(toIndex(s, clamp(x, min, max)) + past);
  };

  const drag = useDrag({
    axis: "x",
    threshold: 4,
    onPress: () => {
      thumb.stop();
      grabbed.current = midAt(stops.current, thumb.value);
      press.to(1);
    },
    onMove: ({ dx }) => dragTo(dx),
    onEnd: ({ vx }) => {
      const s = stops.current;
      const max = s.length - 1;
      const span = max ? (s[max].mid - s[0].mid) / max : 1;
      const landing = thumb.value + project(vx, 0.99) / span;
      const next = clamp(Math.round(landing), 0, max);
      const thrown = Math.abs(vx) > 250;
      thumb.to(next, {
        velocity: vx / span,
        config: thrown ? SPRING.flick : SPRING.ui,
      });
      choose(next);
    },
    onTap: ({ x }) => {
      const el = root.current;
      if (!el) return;
      const at = x - el.getBoundingClientRect().left;
      const s = stops.current;
      const hit = s.findIndex((stop) => at <= stop.right);
      const next = hit < 0 ? s.length - 1 : hit;
      thumb.to(next, { config: SPRING.ui });
      choose(next);
    },
  });

  // The press can end anywhere, including as a scroll, so listen on window.
  useEffect(() => {
    const release = () => {
      if (press.target) press.to(0);
      // A press that became a scroll must not strand a caught thumb.
      if (!thumb.moving && Number.isInteger(thumb.target) && thumb.value !== thumb.target) {
        thumb.to(thumb.target, { config: SPRING.ui });
      }
    };
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    return () => {
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
    };
  }, [press, thumb]);

  const onKeyDown = (event: KeyboardEvent) => {
    const last = options.length - 1;
    const next =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? (selected + 1) % options.length
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? (selected + last) % options.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : -1;
    if (next < 0) return;
    event.preventDefault();
    choose(next);
    document.getElementById(`${id}-${next}`)?.focus();
  };

  const cell =
    "flex flex-auto items-center justify-center whitespace-nowrap rounded-full px-[clamp(6px,2.6vw,12px)] text-[clamp(12px,3.85vw,15px)] font-medium tracking-[-0.01em] sm:px-5 sm:text-[0.9375rem]";

  return (
    <div
      ref={root}
      role="radiogroup"
      aria-label={label}
      className="grab drag-x relative inline-flex max-w-full select-none rounded-full bg-surface"
      style={{ padding: PAD }}
      onKeyDown={onKeyDown}
      {...drag}
    >
      {options.map((o, i) => (
        <button
          key={o.value}
          id={`${id}-${i}`}
          type="button"
          role="radio"
          aria-checked={i === selected}
          tabIndex={i === selected ? 0 : -1}
          // Pointer taps are handled by the drag; this serves Space, Enter and AT.
          onClick={(e) => e.detail === 0 && choose(i)}
          className={`${cell} min-h-11 text-ink-2`}
          style={{ cursor: "inherit" }}
        >
          {o.label}
        </button>
      ))}
      <div
        ref={lit}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex bg-fill text-on-fill"
        style={{ padding: PAD, clipPath: "inset(0 100% 0 0)" }}
      >
        {options.map((o) => (
          <span key={o.value} className={cell}>
            {o.label}
          </span>
        ))}
      </div>
    </div>
  );
}
