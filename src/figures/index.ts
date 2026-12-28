import { lazy, type ComponentType } from "react";
import type { FigureProps } from "./types";

/** Each course's playable figure by file name, loaded when first opened. */
const files = import.meta.glob<{ default: ComponentType<FigureProps> }>("./*.tsx");

export const FIGURES = Object.fromEntries(
  Object.entries(files).map(([path, load]) => [
    path.replace(/^\.\/|\.tsx$/g, ""),
    // One quiet retry covers a dropped connection.
    lazy(() => load().catch(load)),
  ]),
);
