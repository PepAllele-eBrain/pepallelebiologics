/** Small helpers for drawing SVG imperatively, one frame at a time. */

export type Attrs = Record<string, string | number>;

const NS = "http://www.w3.org/2000/svg";

export const r2 = (n: number) => Math.round(n * 100) / 100;

export function set(node: Element, attrs: Attrs) {
  for (const key in attrs) {
    const v = attrs[key];
    node.setAttribute(key, typeof v === "number" ? String(r2(v)) : v);
  }
}

export function el<K extends keyof SVGElementTagNameMap>(
  parent: Element,
  tag: K,
  attrs: Attrs = {},
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, tag);
  set(node, attrs);
  parent.appendChild(node);
  return node;
}

export function label(
  parent: Element,
  x: number,
  y: number,
  value: string,
  options: { size: number; fill?: string; anchor?: string; weight?: number },
) {
  const node = el(parent, "text", {
    x,
    y,
    "text-anchor": options.anchor ?? "middle",
  });
  node.textContent = value;
  node.style.fill = options.fill ?? "var(--ink-2)";
  node.style.fontSize = `${options.size}px`;
  node.style.fontWeight = String(options.weight ?? 500);
  return node;
}

/** Set opacity, and drop the node from rendering entirely at zero. */
export function show(node: SVGElement, opacity: number) {
  if (opacity <= 0.004) {
    node.style.display = "none";
    return false;
  }
  node.style.display = "";
  node.setAttribute("opacity", String(r2(Math.min(1, opacity))));
  return true;
}

/** Linear progress of q between a and b, held at 0 and 1 outside. */
export const ramp = (q: number, a: number, b: number) =>
  Math.min(1, Math.max(0, (q - a) / (b - a)));

/** The same, eased at both ends. */
export function ease(q: number, a: number, b: number) {
  const t = ramp(q, a, b);
  return t * t * (3 - 2 * t);
}

/** Interpolate a scale so that zooming feels even throughout. */
export const zoom = (from: number, to: number, t: number) =>
  Math.exp(Math.log(from) + (Math.log(to) - Math.log(from)) * t);

/** Transform that scales about `at` and then carries `at` to `to`. */
export const place = (
  to: { x: number; y: number },
  scale: number,
  at: { x: number; y: number },
) =>
  `translate(${r2(to.x)} ${r2(to.y)}) scale(${Math.round(scale * 1e4) / 1e4}) translate(${r2(-at.x)} ${r2(-at.y)})`;

/** Repeatable scatter in [0, 1). */
export function scatter(n: number) {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * A strip of double-stranded DNA that can lie straight or bend into a ring.
 * `s` runs along its middle, `r` runs across it (positive is outside).
 */
export type Strip = { cx: number; y: number; bend: number };

export function stripPoint({ cx, y, bend }: Strip, s: number, r: number) {
  if (Math.abs(bend) < 1e-5) return { x: cx + s, y: y - r, angle: 0 };
  const radius = 1 / bend;
  const a = s * bend;
  return {
    x: cx + (radius + r) * Math.sin(a),
    y: y + radius - (radius + r) * Math.cos(a),
    angle: (a * 180) / Math.PI,
  };
}

function along(strip: Strip, from: number, to: number, r: number) {
  const n = Math.max(2, Math.ceil(Math.abs(to - from) / 12));
  let d = "";
  for (let i = 0; i <= n; i++) {
    const p = stripPoint(strip, from + ((to - from) * i) / n, r);
    d += `${r2(p.x)} ${r2(p.y)} `;
  }
  return d;
}

/** Outline of a strip whose two strands may end at different places. */
export function stripPath(
  strip: Strip,
  outer: readonly [number, number],
  inner: readonly [number, number],
  thickness: number,
) {
  const h = thickness / 2;
  return `M${along(strip, outer[0], outer[1], h)}L${along(strip, outer[1], inner[1], 0)}L${along(strip, inner[1], inner[0], -h)}L${along(strip, inner[0], outer[0], 0)}Z`;
}

export const stripLine = (strip: Strip, from: number, to: number, r: number) =>
  `M${along(strip, from, to, r)}`;

/** Short bars across a strip, one per base-pair step. */
export function stripRungs(
  strip: Strip,
  from: number,
  to: number,
  gap: number,
  r: number,
) {
  let d = "";
  const n = Math.max(0, Math.floor((to - from) / gap));
  const start = (from + to) / 2 - ((n - 1) * gap) / 2;
  for (let i = 0; i < n; i++) {
    const a = stripPoint(strip, start + i * gap, r);
    const b = stripPoint(strip, start + i * gap, -r);
    d += `M${r2(a.x)} ${r2(a.y)}L${r2(b.x)} ${r2(b.y)}`;
  }
  return d;
}
