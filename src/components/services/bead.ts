import { el, place, show } from "./svg";

/** The one symbol for the changed base, wherever the molecule goes. */
export function bead(parent: Element) {
  const g = el(parent, "g");
  el(g, "circle", { r: 14, fill: "var(--bg)", stroke: "var(--ink)", "stroke-width": 3 });
  el(g, "circle", { r: 6, fill: "var(--ink)" });
  return (x: number, y: number, scale = 1, opacity = 1) => {
    if (show(g, opacity)) {
      g.setAttribute("transform", place({ x, y }, scale, { x: 0, y: 0 }));
    }
  };
}
