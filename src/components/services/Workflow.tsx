import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { sliderKey, useDrag } from "../../lib/drag";
import { useMediaQuery } from "../../lib/hooks";
import { SPRING, clamp, project, softClamp, useSpring } from "../../lib/spring";
import Segmented from "../Segmented";
import { createFilm } from "./film";
import {
  STANDING_NOTE,
  STEPS,
  WORKFLOW_OPTIONS,
  matchingStep,
  type WorkflowId,
} from "./workflows";

/** Ruler marks between one stop and the next. */
const DIVISIONS = 8;
/** Room at each end of the track for half the thumb. */
const PAD = 22;

/** The drawing runs on to both edges of the window, but never over the text. */
const BLEED = { clipPath: "inset(0 calc(50% - 50vw))" };

/** Longer trips take a little longer, so the film stays watchable. */
const play = (distance: number) => ({
  damping: 1,
  response: 0.75 + 0.22 * Math.min(6, Math.abs(distance)),
});

export default function Workflow() {
  const [workflow, setWorkflow] = useState<WorkflowId>("cloning");
  const [step, setStep] = useState(0);
  const wide = useMediaQuery("(min-width: 1024px)");
  const clipId = `read${useId().replace(/\W/g, "")}`;

  const steps = STEPS[workflow];
  const last = steps.length - 1;

  const svg = useRef<SVGSVGElement>(null);
  const film = useRef<ReturnType<typeof createFilm> | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const ticks = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLDivElement>(null);
  const grip = useRef<HTMLDivElement>(null);
  const width = useRef(1);
  const grabbed = useRef(0);

  /** Everything on screen follows this one position, in steps. */
  const paint = (p: number) => {
    film.current?.draw(p);
    if (thumb.current) {
      thumb.current.style.transform = `translate3d(${PAD + (p / last) * width.current}px, 0, 0)`;
    }
    // The ruler swells around the thumb.
    const marks = ticks.current?.children;
    if (marks) {
      const reach = press.value;
      for (let i = 0; i < marks.length; i++) {
        const d = Math.abs(i - p * DIVISIONS);
        const near = Math.exp(-(d * d) / 14);
        const major = i % DIVISIONS === 0;
        const mark = marks[i] as HTMLElement;
        mark.style.transform = `scaleY(${((major ? 0.52 : 0.2) + near * (0.22 + 0.26 * reach)).toFixed(3)})`;
        mark.style.opacity = i <= p * DIVISIONS + 0.01 ? "1" : major ? "0.6" : "0.38";
      }
    }
  };
  const position = useSpring(0, (p) => {
    paint(p);
    setStep(clamp(Math.round(p), 0, last));
  });
  const press = useSpring(
    0,
    (v) => {
      if (grip.current) grip.current.style.transform = `scale(${1 + v * 0.14})`;
      paint(position.value);
    },
    { damping: 1, response: 0.22 },
  );
  const fade = useSpring(1, (v) => {
    if (svg.current) svg.current.style.opacity = String(v);
  });

  const repaint = useRef(paint);
  useLayoutEffect(() => {
    repaint.current = paint;
  });

  useLayoutEffect(() => {
    if (!svg.current) return;
    const made = createFilm(svg.current, workflow, wide, clipId);
    film.current = made;
    repaint.current(position.value);
    return () => {
      made.destroy();
      film.current = null;
    };
  }, [workflow, wide, clipId, position]);

  useLayoutEffect(() => {
    const el = track.current;
    if (!el) return;
    const measure = () => {
      width.current = Math.max(1, el.clientWidth - PAD * 2);
      repaint.current(position.value);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [position]);

  const go = (target: number) => {
    const to = clamp(target, 0, last);
    position.to(to, { config: play(to - position.value) });
  };

  const drag = useDrag({
    axis: "x",
    threshold: 4,
    onPress: () => {
      position.stop();
      grabbed.current = position.value;
      press.to(1);
    },
    onMove: ({ dx }) => {
      const w = width.current;
      const x = softClamp((grabbed.current / last) * w + dx, 0, w, 48);
      position.set((x / w) * last);
    },
    onEnd: ({ vx }) => {
      const perStep = width.current / last;
      const landing = position.value + project(vx, 0.994) / perStep;
      const to = clamp(Math.round(landing), 0, last);
      const thrown = Math.abs(vx) > 250;
      const far = Math.abs(to - position.value);
      position.to(to, {
        velocity: vx / perStep,
        config: thrown
          ? { ...SPRING.flick, response: SPRING.flick.response + 0.14 * far }
          : SPRING.move,
      });
    },
    onTap: ({ x }) => {
      const box = track.current?.getBoundingClientRect();
      if (!box) return;
      go(Math.round(((x - box.left - PAD) / width.current) * last));
    },
  });

  // A press can end anywhere, or turn into a page scroll. Never leave the film
  // stranded between two steps when it does.
  useEffect(() => {
    const release = () => {
      if (!press.target) return;
      press.to(0);
      if (!position.moving && !Number.isInteger(position.value)) {
        position.to(Math.round(position.value), { config: SPRING.move });
      }
    };
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    return () => {
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
    };
  }, [position, press]);

  const onKeyDown = (event: KeyboardEvent) => {
    const next = sliderKey(event.key, position.target, { min: 0, max: last, step: 1 });
    if (next === null) return;
    event.preventDefault();
    go(next);
  };

  const choose = (next: WorkflowId) => {
    const nextLast = STEPS[next].length - 1;
    // Hold the thumb where it is, then travel to the same moment in the other
    // workflow.
    const same = matchingStep(next, step);
    position.set((position.value / last) * nextLast);
    setWorkflow(next);
    fade.set(0);
    fade.to(1, { config: SPRING.move });
    position.to(same, { config: play(1) });
    setStep(clamp(Math.round(position.value), 0, nextLast));
  };

  const current = steps[Math.min(step, last)];
  const marks = last * DIVISIONS + 1;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-5">
        <h3 className="heading">Consulting workflow</h3>
        <Segmented
          label="Workflow"
          options={WORKFLOW_OPTIONS}
          value={workflow}
          onChange={choose}
        />
      </div>

      <div
        className="mt-8 lg:mt-6"
        style={
          wide
            ? {
                // The whole instrument fits one screen.
                aspectRatio: "1200 / 560",
                width: "100%",
                maxHeight: "max(26rem, 100svh - 24rem)",
                ...BLEED,
              }
            : {
                aspectRatio: "1",
                width: "min(100vw, 36rem)",
                marginInline: "calc(50% - min(50vw, 18rem))",
                ...BLEED,
              }
        }
      >
        <svg ref={svg} className="figure overflow-visible" aria-hidden="true" />
      </div>

      <div
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label={`${WORKFLOW_OPTIONS.find((o) => o.value === workflow)?.label} steps`}
        aria-valuemin={1}
        aria-valuemax={last + 1}
        aria-valuenow={step + 1}
        aria-valuetext={`Step ${step + 1} of ${last + 1}, ${current.title}`}
        onKeyDown={onKeyDown}
        className="grab drag-x relative mt-6 h-18 select-none rounded-2xl"
        {...drag}
      >
        <div
          ref={ticks}
          key={marks}
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 flex items-center justify-between"
          style={{ left: PAD - 1, right: PAD - 1 }}
        >
          {Array.from({ length: marks }, (_, i) => (
            <span key={i} className="h-12 w-0.5 bg-ink" />
          ))}
        </div>
        <div
          ref={thumb}
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 flex items-center"
        >
          <div
            ref={grip}
            className="-ml-3.5 flex h-15 w-7 items-center justify-center gap-1 rounded-full bg-fill"
            style={{ boxShadow: "0 0 0 5px var(--bg)" }}
          >
            <span className="h-4 w-0.5 rounded-full bg-on-fill" />
            <span className="h-4 w-0.5 rounded-full bg-on-fill" />
          </div>
        </div>
      </div>

      <div className={`mt-7 grid gap-x-12 gap-y-8 ${
          workflow === "mutagenesis"
            ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)_auto]"
            : "lg:grid-cols-[minmax(0,1fr)_auto]"
        }`}>
        {/* Every step shares one cell, so the height never changes. */}
        <div className="grid max-w-[38rem]">
          {steps.map((s, i) => (
            <div
              key={s.title}
              className="[grid-area:1/1]"
              style={{ visibility: i === step ? "visible" : "hidden" }}
            >
              <p className="small mb-1.5 text-ink-3">
                Step {i + 1} of {steps.length}
              </p>
              <h4 className="heading">{s.title}</h4>
              <p className="mt-2.5 text-pretty text-ink-2">{s.text}</p>
            </div>
          ))}
        </div>
        {workflow === "mutagenesis" && (
          <div className="order-3 border-t border-line pt-6 lg:order-none lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
            <h4 className="font-semibold tracking-[-0.01em]">{STANDING_NOTE.title}</h4>
            <p className="small mt-2 text-ink-2">{STANDING_NOTE.text}</p>
          </div>
        )}
        <div className="flex gap-3 lg:self-start">
          <button
            type="button"
            className="btn btn-quiet flex-1 aria-disabled:opacity-40 lg:flex-none"
            aria-disabled={step === 0}
            onClick={() => step > 0 && go(Math.round(position.target) - 1)}
          >
            Previous
          </button>
          <button
            type="button"
            className="btn flex-1 aria-disabled:opacity-40 lg:flex-none"
            aria-disabled={step === last}
            onClick={() => step < last && go(Math.round(position.target) + 1)}
          >
            Next
          </button>
        </div>
        <p role="status" className="sr-only">
          {`${current.title}. ${current.text}`}
        </p>
      </div>
    </div>
  );
}
