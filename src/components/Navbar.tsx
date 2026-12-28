import { useCallback, useEffect, useRef, useState } from "react";
import Logo from "./Logo";
import { useDrag } from "../lib/drag";
import { useMediaQuery } from "../lib/hooks";
import { SPRING, clamp, project, rubberband, useSpring } from "../lib/spring";

const LINKS = [
  { href: "#about", label: "About us" },
  { href: "#academy", label: "Academy" },
  { href: "#courses", label: "Courses" },
  { href: "#services", label: "Services" },
  { href: "#contact", label: "Contact us" },
];

/** Tone and id of whichever section is under the bar. */
function useSectionBeneath() {
  const [beneath, setBeneath] = useState({ tone: "dark", id: "top" });
  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      const line = 48;
      const middle = window.innerHeight * 0.4;
      let tone = "light";
      let id = "";
      document.querySelectorAll<HTMLElement>("section[data-tone]").forEach((el) => {
        const box = el.getBoundingClientRect();
        if (box.top <= line && box.bottom > line) tone = el.dataset.tone!;
        if (box.top <= middle && box.bottom > middle) id = el.id;
      });
      setBeneath((old) => (old.tone === tone && old.id === id ? old : { tone, id }));
    };
    const queue = () => {
      frame ||= requestAnimationFrame(read);
    };
    read();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
    };
  }, []);
  return beneath;
}

export default function Navbar() {
  const { tone, id } = useSectionBeneath();
  const [open, setOpen] = useState(false);
  const wide = useMediaQuery("(min-width: 60rem)");
  const shown = open && !wide;
  if (wide && open) setOpen(false);

  /* Desktop: one marker glides between links instead of each fading alone. */
  const row = useRef<HTMLUListElement>(null);
  const marker = useRef<HTMLSpanElement>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const target = hovered ?? (LINKS.some((l) => l.href === `#${id}`) ? `#${id}` : null);
  const box = useRef({ x: 0, w: 0, visible: false });
  const paint = () => {
    if (!marker.current) return;
    marker.current.style.transform = `translateX(${box.current.x}px)`;
    marker.current.style.width = `${box.current.w}px`;
  };
  const left = useSpring(0, (v) => {
    box.current.x = v;
    paint();
  });
  const width = useSpring(0, (v) => {
    box.current.w = Math.max(0, v);
    paint();
  });
  useEffect(() => {
    const link = target && row.current?.querySelector<HTMLElement>(`a[href="${target}"]`);
    if (!link) {
      box.current.visible = false;
      return;
    }
    const item = link.parentElement!;
    if (box.current.visible) {
      left.to(item.offsetLeft);
      width.to(item.offsetWidth);
    } else {
      left.set(item.offsetLeft);
      width.set(item.offsetWidth);
      box.current.visible = true;
    }
  }, [target, wide, left, width]);

  /* Mobile: a sheet that grows out of the bar and can be pushed back into it. */
  const sheet = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const reveal = useSpring(
    0,
    (v) => {
      const el = sheet.current;
      if (!el) return;
      const past = v > 1 ? 1 + (v - 1) * 0.5 : v;
      el.style.transform = `translateY(${(past - 1) * 28}px) scale(${0.94 + 0.06 * past})`;
      el.style.opacity = String(clamp(v * 1.3, 0, 1));
      el.style.visibility = v < 0.01 ? "hidden" : "visible";
      if (scrim.current) scrim.current.style.opacity = String(clamp(v, 0, 1));
    },
    SPRING.sheet,
  );
  useEffect(() => {
    reveal.to(shown ? 1 : 0, { config: shown ? SPRING.sheet : SPRING.ui });
  }, [shown, reveal]);

  const close = useCallback((refocus = true) => {
    setOpen(false);
    if (refocus) button.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (!shown) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shown, close]);

  const grabbed = useRef(1);
  const drag = useDrag({
    axis: "y",
    onPress: () => {
      reveal.stop();
      grabbed.current = reveal.value;
    },
    onMove: ({ dy }) => {
      const height = sheet.current?.offsetHeight ?? 300;
      const pull = dy > 0 ? rubberband(dy, height) * 0.4 : dy;
      reveal.set(Math.max(0, grabbed.current + pull / height));
    },
    onEnd: ({ dy, vy }) => {
      const height = sheet.current?.offsetHeight ?? 300;
      const velocity = vy / height;
      if (dy + project(vy) < -height * 0.35) {
        reveal.to(0, { velocity, config: SPRING.ui });
        close();
      } else {
        reveal.to(1, { velocity, config: SPRING.sheet });
      }
    },
    onTap: () => reveal.to(shown ? 1 : 0),
    onCancel: () => reveal.to(shown ? 1 : 0),
  });

  return (
    <header
      data-tone={tone}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (shown && next && !event.currentTarget.contains(next)) close(false);
      }}
      className="fixed inset-x-0 top-0 z-50 !bg-transparent"
    >
      <a
        href="#about"
        className="btn absolute top-3 left-1/2 z-10 -translate-x-1/2 -translate-y-24 focus:translate-y-0"
      >
        Skip to content
      </a>
      <div
        ref={scrim}
        aria-hidden="true"
        // On click, not press, so the same tap cannot reach what is underneath.
        onClick={() => close(false)}
        style={{ opacity: 0 }}
        className={`fixed inset-0 bg-black/40 ${shown ? "" : "pointer-events-none"}`}
      />
      <div className="wrap relative pt-3">
        <nav
          aria-label="Main"
          className="material flex h-16 items-center justify-between rounded-[1.25rem] pr-2 pl-4"
        >
          <a href="#top" aria-label="Pep Allele Biologics, back to top" className="press rounded-lg">
            <Logo className="h-12 w-auto" />
          </a>

          <ul
            ref={row}
            onPointerLeave={() => setHovered(null)}
            className="relative hidden items-center min-[60rem]:flex"
          >
            <li aria-hidden="true" className="contents">
              <span
                ref={marker}
                className={`absolute inset-y-0 left-0 rounded-xl bg-ink/10 transition-opacity duration-200 ${target ? "opacity-100" : "opacity-0"}`}
              />
            </li>
            {LINKS.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  aria-current={link.href === `#${id}` ? "location" : undefined}
                  onPointerEnter={(e) => {
                    if (e.pointerType === "mouse") setHovered(link.href);
                  }}
                  className="press relative flex h-12 items-center rounded-xl px-4 text-[0.9375rem] font-medium"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>

          <button
            ref={button}
            type="button"
            aria-label={shown ? "Close menu" : "Open menu"}
            aria-expanded={shown}
            aria-controls="menu"
            onClick={() => setOpen((v) => !v)}
            className="press flex size-12 items-center justify-center rounded-xl min-[60rem]:hidden"
          >
            <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path
                d="M4 8.5h16"
                className="origin-center transition-transform duration-200 ease-out"
                style={{ transform: shown ? "translateY(3.5px) rotate(45deg)" : undefined }}
              />
              <path
                d="M4 15.5h16"
                className="origin-center transition-transform duration-200 ease-out"
                style={{ transform: shown ? "translateY(-3.5px) rotate(-45deg)" : undefined }}
              />
            </svg>
          </button>
        </nav>

        <div
          id="menu"
          ref={sheet}
          inert={!shown}
          {...drag}
          style={{ visibility: "hidden", transformOrigin: "calc(100% - 3rem) 0" }}
          className="absolute inset-x-[clamp(1.25rem,4vw,2.5rem)] top-[5.25rem] touch-none rounded-[1.5rem] bg-raised p-2 text-ink shadow-(--shadow) select-none min-[60rem]:hidden"
        >
          <ul className="[@media(max-height:30rem)]:grid [@media(max-height:30rem)]:grid-cols-2">
            {LINKS.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  draggable={false}
                  onClick={() => close(false)}
                  className="flex min-h-14 items-center rounded-2xl px-4 [@media(max-height:30rem)]:min-h-11 text-xl font-semibold tracking-[-0.015em] active:bg-ink/10"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
          <a
            href="mailto:info@pepallelebiologics.com"
            draggable={false}
            className="flex min-h-14 items-center rounded-2xl px-4 [@media(max-height:30rem)]:min-h-11 text-ink-2 active:bg-ink/10"
          >
            info@pepallelebiologics.com
          </a>
          <span aria-hidden="true" className="mx-auto mt-1 mb-1 block h-1 w-9 rounded-full bg-mute" />
        </div>
      </div>
    </header>
  );
}
