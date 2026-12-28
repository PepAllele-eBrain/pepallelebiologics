import {
  Suspense,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import data from "./data/courses.json";
import { FIGURES } from "../figures";
import { useTouchDrags } from "../lib/drag";
import { useInView, useMediaQuery } from "../lib/hooks";
import { SPRING, useSpring } from "../lib/spring";

type Course = {
  id: string;
  title: string;
  topics: string[];
  /** A playable drawing from src/figures, with a line on how to use it. */
  figure?: string;
  hint?: string;
  /** Otherwise, existing artwork from public/courses. */
  poster?: string;
};
const LEVELS: { title: string; level: string; courses: Course[] }[] = data.levels;
const ALL = LEVELS.flatMap((level) => level.courses);

const topicText = (topic: string) => (topic === "E. coli" ? <i>E. coli</i> : topic);

type Ask = { onAsk?: (subject: string) => void };

function Poster({ name, title }: { name: string; title: string }) {
  const src = `/courses/${name}-embedded-1`;
  return (
    <picture>
      <source type="image/avif" srcSet={`${src}.avif, ${src}@2x.avif 2x`} />
      <img
        src={`${src}.webp`}
        srcSet={`${src}@2x.webp 2x`}
        alt={`Course poster for ${title}`}
        className="h-full w-full object-contain grayscale"
      />
    </picture>
  );
}

/** The playable drawing with its hint, topics and a way to ask about it. */
function Bench({ course, onAsk, heading }: Ask & { course: Course; heading?: ReactNode }) {
  const stage = useRef<HTMLDivElement>(null);
  const active = useInView(stage);
  useTouchDrags(stage);
  const Figure = course.figure ? FIGURES[course.figure] : undefined;
  return (
    <div>
      <div
        ref={stage}
        className="aspect-[4/3] w-full overflow-hidden rounded-[1.75rem] bg-surface"
      >
        <div key={course.id} className="arrive h-full w-full">
          {Figure && (
            <Suspense fallback={null}>
              <Figure active={active} />
            </Suspense>
          )}
          {course.poster && <Poster name={course.poster} title={course.title} />}
        </div>
      </div>
      {course.hint && <p className="small mt-3 text-ink-3">{course.hint}</p>}
      <div className="mt-6 flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
        <div className="max-w-md">
          {heading}
          <ul aria-label="Topics" className="flex flex-wrap text-ink-2">
            {course.topics.map((topic, i) => (
              <li key={topic} className="whitespace-pre">
                {topicText(topic)}
                {i < course.topics.length - 1 ? ", " : ""}
              </li>
            ))}
          </ul>
        </div>
        <button
          type="button"
          onClick={() => onAsk?.(course.title)}
          className="btn shrink-0"
        >
          Ask about this course
        </button>
      </div>
    </div>
  );
}

/** Phones: the figure opens inside the list, right under the course you tap. */
function Drawer({ open, children }: { open: boolean; children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  const spring = useSpring(
    open ? 1 : 0,
    (v) => {
      const el = outer.current;
      if (!el) return;
      const full = inner.current?.offsetHeight ?? 0;
      el.style.height = v === 1 ? "auto" : `${Math.max(0, v * full)}px`;
      el.style.opacity = String(Math.min(1, Math.max(0, v)));
      if (v === 0) setMounted(false);
    },
    SPRING.move,
  );
  useEffect(() => {
    spring.to(open ? 1 : 0);
  }, [open, spring]);
  return (
    <div ref={outer} inert={!open} className="overflow-hidden">
      <div ref={inner}>{mounted && <div className="pt-1 pb-8">{children}</div>}</div>
    </div>
  );
}

export default function Courses({ onAsk }: Ask) {
  const wide = useMediaQuery("(min-width: 64rem)");
  const [picked, setPicked] = useState<string | null>(ALL[0].id);
  const current = ALL.find((course) => course.id === picked) ?? ALL[0];
  const tabs = useRef<Record<string, HTMLButtonElement | null>>({});

  /* One solid marker slides through the list to the course you choose. */
  const marker = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const place = useRef({ y: 0, h: 0 });
  const paint = () => {
    if (!marker.current) return;
    marker.current.style.transform = `translateY(${place.current.y}px)`;
    marker.current.style.height = `${place.current.h}px`;
  };
  const top = useSpring(0, (v) => {
    place.current.y = v;
    paint();
  });
  const height = useSpring(0, (v) => {
    place.current.h = Math.max(0, v);
    paint();
  });
  useEffect(() => {
    if (!wide || !list.current) return;
    const measure = (animate: boolean) => {
      const tab = tabs.current[current.id];
      if (!tab) return;
      const y = tab.getBoundingClientRect().top - list.current!.getBoundingClientRect().top;
      if (animate && place.current.h) {
        top.to(y);
        height.to(tab.offsetHeight);
      } else {
        top.set(y);
        height.set(tab.offsetHeight);
      }
    };
    measure(true);
    let first = true;
    const observer = new ResizeObserver(() => {
      if (!first) measure(false);
      first = false;
    });
    observer.observe(list.current);
    return () => observer.disconnect();
  }, [current, wide, top, height]);

  const onKeyDown = (event: KeyboardEvent) => {
    const at = ALL.indexOf(current);
    const next = {
      ArrowDown: at + 1,
      ArrowUp: at - 1,
      Home: 0,
      End: ALL.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const course = ALL[(next + ALL.length) % ALL.length];
    setPicked(course.id);
    tabs.current[course.id]?.focus();
  };

  return (
    <section id="courses" data-tone="light" className="section">
      <div className="wrap">
        <h2 className="title max-w-3xl">All the biotech skills you need in one place</h2>
        <p className="lede mt-5 max-w-2xl text-ink-2">
          Gain essential knowledge and hands-on expertise to advance your career
          in life sciences with Pep Allele Education.
        </p>

        {wide ? (
          <div className="mt-16 grid grid-cols-12 items-start gap-x-14">
            <div
              ref={list}
              role="tablist"
              aria-label="Courses"
              aria-orientation="vertical"
              onKeyDown={onKeyDown}
              className="relative isolate col-span-5"
            >
              <span
                ref={marker}
                aria-hidden="true"
                className="absolute inset-x-0 top-0 -z-10 rounded-2xl bg-fill"
              />
              {LEVELS.map((level) => (
                <div key={level.title} role="presentation" className="mt-9 [span+&]:mt-0">
                  <p className="small mb-1.5 px-4 text-ink-3">
                    {level.title}, {level.level.toLowerCase()}
                  </p>
                  {level.courses.map((course) => {
                    const selected = course === current;
                    return (
                      <button
                        key={course.id}
                        ref={(el) => {
                          tabs.current[course.id] = el;
                        }}
                        id={`tab-${course.id}`}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        aria-controls="bench"
                        tabIndex={selected ? 0 : -1}
                        onClick={() => setPicked(course.id)}
                        className={`press block w-full rounded-2xl px-4 py-3 text-left text-[1.1875rem] leading-snug font-medium tracking-[-0.014em] transition-colors duration-150 ${
                          selected ? "text-on-fill" : "text-ink hover:text-ink-3"
                        }`}
                      >
                        {course.title}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
            <div
              id="bench"
              role="tabpanel"
              aria-labelledby={`tab-${current.id}`}
              className="sticky top-24 col-span-7"
            >
              <Bench
                course={current}
                onAsk={onAsk}
                heading={<h3 className="heading mb-2">{current.title}</h3>}
              />
            </div>
          </div>
        ) : (
          <div className="mt-12">
            {LEVELS.map((level) => (
              <div key={level.title} className="not-first:mt-12">
                <p className="small mb-2 text-ink-3">
                  {level.title}, {level.level.toLowerCase()}
                </p>
                {level.courses.map((course) => {
                  const open = picked === course.id;
                  return (
                    <div key={course.id} className="border-t border-line last:border-b">
                      <h3>
                        <button
                          type="button"
                          aria-expanded={open}
                          onClick={() => setPicked(open ? null : course.id)}
                          className="flex min-h-16 w-full items-center justify-between gap-4 py-4 text-left text-[1.1875rem] leading-snug font-medium tracking-[-0.014em] active:text-ink-3"
                        >
                          {course.title}
                          <svg viewBox="0 0 20 20" aria-hidden="true" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                            <path d="M3 10h14" />
                            <path
                              d="M10 3v14"
                              className="origin-center transition-transform duration-200 ease-out"
                              style={{ transform: open ? "scaleY(0)" : undefined }}
                            />
                          </svg>
                        </button>
                      </h3>
                      <Drawer open={open}>
                        <Bench course={course} onAsk={onAsk} />
                      </Drawer>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
