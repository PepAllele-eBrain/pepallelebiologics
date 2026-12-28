import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type FormEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import {
  SPRING,
  clamp,
  lerp,
  onFrame,
  prefersReducedMotion,
  useSpring,
} from "../lib/spring";

const SCRIPT_URL =
  "https://script.google.com/macros/s/AKfycbxJOVXyQxzNyGCMbHY18BTUMC7-Y8TmT4Qyvc3K6m2GZpDINZWShSgVmkCKQNeLQvMrOw/exec"; // from Apps Script deployment

const EMAIL = "info@pepallelebiologics.com";
const MAP_EMBED = "https://www.google.com/maps?q=Mumbai&z=15&output=embed";
const MAP_LINK = "https://www.google.com/maps?q=Mumbai";

/* Field names must match the Sheet headers. One bead in the button each. */
const FIELDS = ["Name", "Email", "Subject", "Message"] as const;
type FieldName = (typeof FIELDS)[number];
type Control = HTMLInputElement | HTMLTextAreaElement;
type Errors = Partial<Record<FieldName, string>>;
type Status = "idle" | "sending" | "sent" | "error";

const control = (form: HTMLFormElement, name: FieldName) =>
  form.elements.namedItem(name) as Control;

function problemWith(el: Control): string | undefined {
  const value = el.value.trim();
  if (el.name === "Name" && !value) return "Please enter your name.";
  if (el.name === "Email") {
    if (!value) return "Please enter your email address.";
    if (el.validity.typeMismatch || !/^\S+@\S+\.\S+$/.test(value))
      return "Please use an address like name@example.com.";
  }
  return undefined;
}

/* ---------------------------------------------------------------- icons */

const TICK = "M4.5 10.6 8.4 14.5 15.5 6.2";

function Icon({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={`size-5 shrink-0 ${className ?? ""}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

/* ---------------------------------------------------------------- email */

/** Pressing the address selects it, outwards from the finger, and copies it. */
function EmailAddress() {
  const [result, setResult] = useState<"idle" | "copied" | "failed">("idle");
  const selection = useRef<HTMLSpanElement>(null);
  const origin = useRef(0);
  const timer = useRef(0);

  const sweep = useSpring(0, (v) => {
    const el = selection.current;
    if (!el) return;
    const t = clamp(v, 0, 1);
    const left = origin.current * (1 - t) * 100;
    const right = (1 - origin.current) * (1 - t) * 100;
    el.style.clipPath = `inset(0 ${right}% 0 ${left}% round 6px)`;
    el.style.visibility = t < 0.002 ? "hidden" : "visible";
  });

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const press = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    if (sweep.value < 0.01) {
      const box = selection.current!.getBoundingClientRect();
      origin.current = clamp((event.clientX - box.left) / box.width, 0, 1);
    }
    sweep.to(Math.max(0.16, sweep.value), { config: SPRING.ui });
  };
  const release = () => {
    if (result !== "copied") sweep.to(0, { config: SPRING.move });
  };

  const copy = async () => {
    window.clearTimeout(timer.current);
    const ok = await writeClipboard(EMAIL);
    setResult(ok ? "copied" : "failed");
    sweep.to(ok ? 1 : 0, { config: SPRING.move });
    timer.current = window.setTimeout(() => {
      sweep.to(0, { config: SPRING.move });
      setResult("idle");
    }, 2600);
  };

  return (
    <div className="@container">
      <button
        type="button"
        onPointerDown={press}
        onPointerLeave={release}
        onPointerCancel={release}
        onClick={copy}
        aria-label={`Copy email address ${EMAIL}`}
        className="group -mx-1.5 block touch-manipulation rounded-lg px-1.5 pt-1 text-left select-none"
      >
        <span
          aria-hidden="true"
          className="relative block text-[min(1.75rem,7.3cqi)] lg:text-[min(2.125rem,7.3cqi)] leading-[1.3] font-semibold tracking-[-0.026em] whitespace-nowrap"
        >
          {EMAIL}
          <span
            ref={selection}
            className="absolute inset-y-0 -inset-x-1.5 rounded-md bg-fill px-1.5 text-on-fill"
            style={{ visibility: "hidden" }}
          >
            {EMAIL}
          </span>
        </span>
        <span
          aria-hidden="true"
          className={`mt-1 flex min-h-8 items-center gap-2 ${
            result === "copied" ? "font-semibold text-ink" : "text-ink-2 group-hover:text-ink"
          }`}
        >
          <Icon>
            {result === "copied" ? (
              <path d={TICK} strokeWidth="2.5" />
            ) : (
              <>
                <rect x="7.5" y="7.5" width="9" height="9" rx="2" />
                <path d="M4.5 12.5a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h6a1 1 0 0 1 1 1" />
              </>
            )}
          </Icon>
          {result === "copied"
            ? "Copied"
            : result === "failed"
              ? "Couldn't copy. Use the link below."
              : "Press to copy"}
        </span>
      </button>
      <a
        href={`mailto:${EMAIL}`}
        className="press inline-flex min-h-11 items-center underline decoration-mute decoration-1 underline-offset-4 hover:decoration-ink"
      >
        Write in your mail app
      </a>
      <p className="sr-only" role="status">
        {result === "copied" ? "Email address copied" : result === "failed" ? "Couldn't copy the address" : ""}
      </p>
    </div>
  );
}

async function writeClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const active = document.activeElement as HTMLElement | null;
    const area = document.createElement("textarea");
    area.value = text;
    area.readOnly = true;
    area.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.append(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    area.remove();
    active?.focus({ preventScroll: true });
    return ok;
  }
}

/* ---------------------------------------------------------------- field */

function Field({
  name,
  label,
  error,
  valid = false,
  children,
}: {
  name: FieldName;
  label: string;
  error?: string;
  valid?: boolean;
  children: ReactNode;
}) {
  const id = `contact-${name.toLowerCase()}`;
  return (
    <div>
      <div
        className={`relative rounded-2xl border bg-surface transition-colors duration-150 focus-within:border-ink focus-within:bg-raised focus-within:shadow-[inset_0_0_0_1px_var(--ink)] ${
          error ? "border-ink" : "border-ink-3 hover:border-ink"
        }`}
      >
        <label
          htmlFor={id}
          className="pointer-events-none absolute top-3 left-5 text-[0.9375rem] leading-5 text-ink-2"
        >
          {label}
        </label>
        {children}
        {(valid || error) && (
          <Icon className="pointer-events-none absolute top-1/2 right-5 -translate-y-1/2">
            {error ? ALERT : <path d={TICK} />}
          </Icon>
        )}
      </div>
      <p
        id={`${id}-error`}
        className="min-h-8 px-5 pt-1.5 text-[0.9375rem] leading-5 font-semibold"
      >
        {error}
      </p>
    </div>
  );
}

const ALERT = (
  <>
    <circle cx="10" cy="10" r="8" fill="currentColor" stroke="none" />
    <path d="M10 5.8v4.8M10 14v.05" stroke="var(--bg)" />
  </>
);

const INPUT =
  "block w-full rounded-2xl bg-transparent pt-9 pr-14 pb-3.5 pl-5 text-[1.25rem] leading-7 tracking-[-0.012em] outline-none scroll-mt-40";

/* ---------------------------------------------------------- send button */

const LABELS: Record<Status, string> = {
  idle: "Send message",
  sending: "Sending",
  sent: "Thanks! We'll be in touch.",
  error: "Not sent. Try again",
};
const STATUSES = Object.keys(LABELS) as Status[];

/** One line of the button. Arrives from below, leaves upwards. */
function StatusLabel({ text, shown }: { text: string; shown: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const was = useRef(shown);
  const place = useSpring(shown ? 0 : 1, (v) => {
    const el = ref.current;
    if (!el) return;
    el.style.transform = `translateY(${v * 1.5}em)`;
    el.style.opacity = String(clamp(1 - Math.abs(v) * 1.5, 0, 1));
  });
  useEffect(() => {
    if (was.current === shown) return;
    was.current = shown;
    if (shown && place.value < -0.95) place.set(1);
    place.to(shown ? 0 : -1, { config: SPRING.move });
  }, [shown, place]);
  return (
    <span ref={ref} className="col-start-1 row-start-1 whitespace-nowrap">
      {text}
    </span>
  );
}

/* Loose residues, and where each sits once the chain has formed. */
const LOOSE = [
  [13, 13],
  [49, 28],
  [83, 11],
  [121, 26],
] as const;
const LINKED = [
  [22, 27],
  [52, 13],
  [82, 27],
  [112, 13],
] as const;
/** Chain progress: 0 loose, 1.8 stalled after one bond, 4 fully linked. */
const CHAIN: Record<Status, number> = { idle: 0, sending: 0, sent: 4, error: 1.8 };

/** Four residues, one for each field. They link up when the message is sent. */
function Chain({
  status,
  filled,
  pressed,
}: {
  status: Status;
  filled: readonly boolean[];
  pressed: boolean;
}) {
  const beads = useRef<(SVGGElement | null)[]>([]);
  const cores = useRef<(SVGCircleElement | null)[]>([]);
  const bonds = useRef<(SVGLineElement | null)[]>([]);
  const phase = useRef(0);

  const redraw = () => {
    const at = LOOSE.map(([lx, ly], i) => {
      const m = clamp(chain.value - i * 0.8, 0, 1);
      const x = lerp(lx, LINKED[i][0], m);
      return {
        x: 67 + (x - 67) * (1 - squeeze.value * 0.14),
        y: lerp(ly, LINKED[i][1], m) + Math.sin(phase.current - i * 1.1) * 7 * wave.value,
        solid: Math.max([f0, f1, f2, f3][i].value, (m - 0.2) / 0.8),
      };
    });
    at.forEach((p, i) => {
      beads.current[i]?.setAttribute("transform", `translate(${p.x} ${p.y})`);
      const core = cores.current[i];
      core?.setAttribute("transform", `scale(${clamp(p.solid, 0, 1)})`);
      const next = at[i + 1];
      const bond = bonds.current[i];
      if (!next || !bond) return;
      const t = clamp(chain.value - 0.8 - i * 0.8, 0, 1);
      bond.setAttribute("x1", String(p.x));
      bond.setAttribute("y1", String(p.y));
      bond.setAttribute("x2", String(lerp(p.x, next.x, t)));
      bond.setAttribute("y2", String(lerp(p.y, next.y, t)));
      bond.style.visibility = t > 0.01 ? "visible" : "hidden";
    });
  };

  const chain = useSpring(0, () => redraw(), { damping: 1, response: 0.9 });
  const wave = useSpring(0, () => redraw(), SPRING.move);
  const squeeze = useSpring(0, () => redraw());
  const f0 = useSpring(0, () => redraw());
  const f1 = useSpring(0, () => redraw());
  const f2 = useSpring(0, () => redraw());
  const f3 = useSpring(0, () => redraw());

  useEffect(() => {
    chain.to(CHAIN[status]);
    if (status !== "sending" || prefersReducedMotion()) return;
    wave.to(1);
    const off = onFrame((dt) => {
      phase.current += dt * 7;
      if (!wave.moving) wave.onChange(wave.value);
    });
    return () => {
      off();
      wave.to(0);
    };
  }, [status, chain, wave]);

  useEffect(() => {
    squeeze.to(pressed ? 1 : 0);
  }, [pressed, squeeze]);

  useEffect(() => {
    [f0, f1, f2, f3].forEach((f, i) => f.to(filled[i] ? 1 : 0));
  }, [filled, f0, f1, f2, f3]);

  return (
    <svg
      viewBox="0 0 134 40"
      className="h-auto w-[4.75rem] shrink-0 overflow-visible sm:w-[8.375rem]"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      {[0, 1, 2].map((i) => (
        <line
          key={i}
          ref={(el) => {
            bonds.current[i] = el;
          }}
          strokeWidth="4"
          strokeLinecap="round"
        />
      ))}
      {LOOSE.map(([x, y], i) => (
        <g
          key={x}
          ref={(el) => {
            beads.current[i] = el;
          }}
          transform={`translate(${x} ${y})`}
        >
          <circle r="8" strokeWidth="2" fill="var(--fill)" />
          <circle
            ref={(el) => {
              cores.current[i] = el;
            }}
            r="9"
            fill="currentColor"
            stroke="none"
            transform="scale(0)"
          />
        </g>
      ))}
    </svg>
  );
}

function SendButton({ status, filled }: { status: Status; filled: readonly boolean[] }) {
  const [pressed, setPressed] = useState(false);
  const up = () => setPressed(false);
  return (
    <button
      type="submit"
      aria-label={LABELS[status]}
      aria-disabled={status === "sending"}
      onPointerDown={(e) => e.button === 0 && setPressed(true)}
      onPointerUp={up}
      onPointerLeave={up}
      onPointerCancel={up}
      className="press flex min-h-[4.5rem] w-full touch-manipulation items-center justify-between gap-3 overflow-hidden rounded-full bg-fill px-5 text-left text-[0.9375rem] min-[24rem]:px-6 min-[24rem]:text-[1.0625rem] font-medium tracking-[-0.01em] text-on-fill sm:px-8 sm:text-[1.25rem]"
    >
      <span aria-hidden="true" className="grid min-w-0">
        {STATUSES.map((s) => (
          <StatusLabel key={s} text={LABELS[s]} shown={s === status} />
        ))}
      </span>
      <Chain status={status} filled={filled} pressed={pressed} />
    </button>
  );
}

/* ------------------------------------------------------------------ map */

/** Nothing is requested from Google until the visitor asks for the map. */
function MapPanel() {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const pin = useRef<SVGGElement>(null);
  const foot = useRef<SVGEllipseElement>(null);

  const lift = useSpring(0, (v) => {
    pin.current?.setAttribute("transform", `translate(200 ${178 - v * 22})`);
    foot.current?.setAttribute("transform", `translate(200 178) scale(${1 - v * 0.45})`);
  });
  const reveal = useSpring(0, (v) => {
    if (frame.current) frame.current.style.opacity = String(v);
  }, SPRING.move);

  useEffect(() => {
    if (open) frame.current?.focus({ preventScroll: true });
  }, [open]);

  const down = () => lift.to(0, { config: SPRING.ui });

  return (
    <div>
      <div className="relative aspect-[4/3] overflow-hidden rounded-3xl bg-surface sm:aspect-[2/1] lg:aspect-[4/3]">
        <svg viewBox="0 0 400 300" className="figure absolute inset-0" aria-hidden="true">
          <g fill="none" stroke="var(--mute)" strokeWidth="1.5">
            <ellipse cx="200" cy="178" rx="58" ry="14" />
            <ellipse cx="200" cy="178" rx="106" ry="26" />
            <ellipse cx="200" cy="178" rx="160" ry="40" stroke="var(--line)" />
          </g>
          <ellipse ref={foot} rx="22" ry="6.5" fill="var(--mute)" transform="translate(200 178)" />
          <g ref={pin} transform="translate(200 178)">
            <path
              d="M0 0C-9-30-48-58-48-100a48 48 0 0 1 96 0C48-58 9-30 0 0Z"
              fill="var(--ink)"
            />
            <circle cy="-100" r="17" fill="var(--surface)" />
          </g>
        </svg>
        {open ? (
          <>
            <p role="status" className="absolute inset-x-0 bottom-6 text-center text-ink-2">
              {loaded ? "" : "Loading map"}
            </p>
            <div ref={frame} tabIndex={-1} className="absolute inset-0 opacity-0 outline-none">
              <iframe
                title="Map of Mumbai, India"
                src={MAP_EMBED}
                className="h-full w-full"
                style={{ filter: "grayscale(1) contrast(1.05)" }}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                onLoad={() => {
                  setLoaded(true);
                  reveal.to(1);
                }}
              />
            </div>
          </>
        ) : (
          <button
            type="button"
            className="btn absolute bottom-4 left-1/2 -translate-x-1/2"
            onPointerDown={() => lift.to(1, { config: SPRING.ui })}
            onPointerLeave={down}
            onPointerCancel={down}
            onClick={() => {
              down();
              setOpen(true);
            }}
          >
            Show map
          </button>
        )}
      </div>
      <p className="small mt-3 flex flex-wrap items-center justify-between gap-x-6 text-ink-2">
        <span>The map is loaded from Google.</span>
        <a
          href={MAP_LINK}
          target="_blank"
          rel="noreferrer"
          className="press inline-flex min-h-11 items-center text-ink underline decoration-mute decoration-1 underline-offset-4 hover:decoration-ink"
        >
          Open in Google Maps
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>
    </div>
  );
}

/* -------------------------------------------------------------- section */

const NOTHING = FIELDS.map(() => false);

export default function ContactUs({
  request,
}: {
  request?: { subject: string; id: number };
}) {
  const form = useRef<HTMLFormElement>(null);
  const busy = useRef(false);
  const [status, setStatus] = useState<Status>("idle");
  const [errors, setErrors] = useState<Errors>({});
  const [valid, setValid] = useState<Partial<Record<FieldName, boolean>>>({});
  const [filled, setFilled] = useState<readonly boolean[]>(NOTHING);

  const subject = request?.subject;
  const requestId = request?.id;
  useEffect(() => {
    const el = form.current;
    if (!el || requestId === undefined || subject === undefined) return;
    const field = control(el, "Subject");
    field.value = subject;
    // Goes through onInput below, exactly as if it had been typed.
    field.dispatchEvent(new Event("input", { bubbles: true }));
    const empty = FIELDS.find((name) => !control(el, name).value.trim());
    control(el, empty ?? "Message").focus({ preventScroll: true });
  }, [requestId, subject]);

  const check = (el: Control) => {
    const name = el.name as FieldName;
    const problem = problemWith(el);
    setErrors((was) => ({ ...was, [name]: problem }));
    setValid((was) => ({ ...was, [name]: !problem && el.required }));
    return problem;
  };

  const onInput = (event: FormEvent<HTMLFormElement>) => {
    const el = event.target as Control;
    const name = el.name as FieldName;
    if (!FIELDS.includes(name)) return;
    const at = FIELDS.indexOf(name);
    const has = el.value.trim() !== "";
    setFilled((was) => (was[at] === has ? was : was.map((f, i) => (i === at ? has : f))));
    if (!busy.current) setStatus("idle");
    // Once a field has been judged, keep the verdict current while typing.
    if (errors[name] || valid[name]) check(el);
  };

  const onBlur = (event: FocusEvent<HTMLFormElement>) => {
    const el = event.target as unknown as Control;
    // Tabbing past an untouched field is not a mistake yet.
    if ((el.name === "Name" || el.name === "Email") && el.value) check(el);
  };

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const el = event.currentTarget;
    const data = new FormData(el);

    // Honeypot (optional anti-spam)
    if ((data.get("_gotcha") as string)?.length) return;

    const wrong = FIELDS.map((name) => control(el, name)).filter((f) => check(f));
    if (wrong.length) {
      setStatus("idle");
      wrong[0].focus();
      return;
    }

    busy.current = true;
    setStatus("sending");
    try {
      // The Apps Script reply is opaque, so this only confirms it left.
      await fetch(SCRIPT_URL, { method: "POST", mode: "no-cors", body: data });
      // Anything typed or changed while it was sending stays.
      const kept = FIELDS.map((name) => {
        const field = control(el, name);
        if (field.value === data.get(name)) field.value = "";
        return field.value.trim() !== "";
      });
      setFilled(kept);
      setErrors({});
      setValid({});
      setStatus("sent");
    } catch {
      setStatus("error");
    } finally {
      busy.current = false;
    }
  }

  const describe = (name: FieldName) => ({
    id: `contact-${name.toLowerCase()}`,
    name,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `contact-${name.toLowerCase()}-error` : undefined,
  });

  return (
    <section id="contact" data-tone="light" className="section">
      <div className="wrap grid grid-cols-[minmax(0,1fr)] gap-x-[clamp(3rem,8vw,7rem)] gap-y-12 lg:grid-cols-[5fr_7fr] lg:grid-rows-[auto_1fr]">
        <div>
          <h2 className="title">Contact us</h2>
          <div className="mt-8">
            <EmailAddress />
          </div>
          <div className="mt-6 text-ink-2">
            <p>Online support 24×7</p>
            <p>Mumbai, India</p>
            <p>Mon–Sat 10:00 am–7:00 pm</p>
          </div>
        </div>

        <form
          ref={form}
          onSubmit={onSubmit}
          onInput={onInput}
          onBlur={onBlur}
          noValidate
          aria-label="Send us a message"
          className="lg:col-start-2 lg:row-span-2 lg:row-start-1"
        >
          {/* Honeypot */}
          <input type="text" name="_gotcha" className="hidden" tabIndex={-1} autoComplete="off" />

          <Field name="Name" label="Your name" error={errors.Name} valid={valid.Name}>
            <input {...describe("Name")} type="text" autoComplete="name" required className={INPUT} />
          </Field>
          <Field name="Email" label="Your email" error={errors.Email} valid={valid.Email}>
            <input
              {...describe("Email")}
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              required
              className={INPUT}
            />
          </Field>
          <Field name="Subject" label="Subject">
            <input {...describe("Subject")} type="text" className={INPUT} />
          </Field>
          <Field name="Message" label="Your message (optional)">
            <textarea
              {...describe("Message")}
              rows={5}
              className={`${INPUT} field-sizing-content max-h-96 min-h-44 resize-none lg:min-h-[15.4rem]`}
            />
          </Field>

          <SendButton status={status} filled={filled} />
          <p role="status" className="min-h-14 px-6 pt-3 text-[0.9375rem] leading-5 sm:px-8">
            {status === "error" ? (
              <span className="font-semibold">
                Something went wrong. Please try again. Everything you typed is still here.
              </span>
            ) : (
              <span className="sr-only">{status === "idle" ? "" : LABELS[status]}</span>
            )}
          </p>
        </form>

        <MapPanel />
      </div>
    </section>
  );
}
