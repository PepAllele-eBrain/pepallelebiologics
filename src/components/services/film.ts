import { copies, tube } from "./tube";
import { gelRun } from "./gel";
import { ladder } from "./ladder";
import { overview } from "./overview";
import { plasmid } from "./plasmid";
import { cell, plate } from "./plate";
import { createStage } from "./stage";
import { el, set } from "./svg";
import { trace } from "./trace";
import { STEPS, filmAt, type WorkflowId } from "./workflows";

/**
 * Builds the film for one workflow inside `svg` and returns `draw(p)`, where p
 * runs from 0 to steps - 1 and may stray past either end while rubber-banding.
 */
export function createFilm(
  svg: SVGSVGElement,
  workflow: WorkflowId,
  wide: boolean,
  id: string,
) {
  const mutant = workflow === "mutagenesis";
  const stage = createStage(wide, mutant);
  set(svg, { viewBox: `0 0 ${stage.W} ${stage.H}` });
  const root = el(svg, "g", { "aria-hidden": "true" });
  const layer = () => el(root, "g");
  const last = STEPS[workflow].length - 1;

  const drawTube = tube(layer(), stage);
  const drawGel = gelRun(layer(), stage);
  const drawCopies = copies(layer(), stage);
  const drawLadder = ladder(layer(), stage);
  const drawPlate = plate(layer(), stage);
  const drawCell = cell(layer(), stage);
  const ringLayer = layer();
  if (wide) {
    // The ring is larger than the stage; let it dissolve at the lower edge.
    const defs = el(root, "defs");
    const fade = el(defs, "linearGradient", { id: `${id}f`, x1: 0, x2: 0, y1: 0, y2: 1 });
    el(fade, "stop", { offset: 0.8, "stop-color": "currentColor" });
    el(fade, "stop", { offset: 1, "stop-color": "currentColor", "stop-opacity": 0 });
    const box = { x: -1200, y: 0, width: 3600, height: stage.H };
    const mask = el(defs, "mask", { id: `${id}m`, maskUnits: "userSpaceOnUse", ...box });
    mask.style.setProperty("mask-type", "alpha");
    el(mask, "rect", { ...box, fill: `url(#${id}f)` });
    set(ringLayer, { mask: `url(#${id}m)` });
  }
  const drawPlasmid = plasmid(el(ringLayer, "g"), stage);
  const drawTrace = trace(layer(), stage, id);
  const map = mutant ? null : overview(layer(), stage);

  const draw = (p: number) => {
    const q = filmAt(workflow, Math.min(last, Math.max(0, p)));
    drawLadder(q, p);
    drawTube(q);
    drawCopies(q);
    drawGel(q);
    drawPlate(q);
    drawCell(q);
    drawPlasmid(q);
    drawTrace(q, map?.corner ?? { x: 0, y: 0 }, map?.small ?? 1);
    map?.update(q);
  };
  return { draw, destroy: () => root.remove() };
}
