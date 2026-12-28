import {
  useEffect,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";

export type DragInfo = {
  /** Distance moved since the drag was recognised, in CSS px. */
  dx: number;
  dy: number;
  /** Live pointer position in viewport coordinates. */
  x: number;
  y: number;
  /** Release velocity in px/s. Zero until `onEnd`. */
  vx: number;
  vy: number;
};

export type DragHandlers = {
  axis?: "x" | "y" | "both";
  /** Movement needed before a press becomes a drag. Default 6px. */
  threshold?: number;
  /** Pointer down. Freeze any running spring here so it can be caught. */
  onPress?: (info: DragInfo, event: PointerEvent) => void;
  onStart?: (info: DragInfo) => void;
  onMove?: (info: DragInfo) => void;
  /** The drag ended (or was cancelled). Hand vx / vy to a spring. */
  onEnd?: (info: DragInfo) => void;
  /** Released without ever becoming a drag. */
  onTap?: (info: DragInfo) => void;
  /**
   * The press was abandoned before it became a drag, usually because the page
   * scrolled instead. Let go of anything frozen in `onPress`.
   */
  onCancel?: () => void;
};

/**
 * Pointer drag with 1:1 tracking, direction lock and release velocity.
 * Spread the result on an element, and give that element the matching CSS
 * touch-action: `pan-y` for axis x, `pan-x` for axis y, `none` for both.
 *
 * The pointer is captured only once the drag is recognised, so buttons inside
 * the element still receive ordinary clicks.
 */
export function useDrag(handlers: DragHandlers) {
  const latest = useRef(handlers);
  const cleanup = useRef<(() => void) | null>(null);
  useEffect(() => {
    latest.current = handlers;
  });
  useEffect(() => () => cleanup.current?.(), []);

  const onPointerDown = (event: ReactPointerEvent<Element>) => {
    if (event.button !== 0 || cleanup.current) return;
    const el = event.currentTarget;
    const id = event.pointerId;
    const start = { x: event.clientX, y: event.clientY };
    let origin = start;
    let dragging = false;
    let history = [{ ...start, t: event.timeStamp }];

    const info = (x: number, y: number, vx = 0, vy = 0): DragInfo => ({
      dx: x - origin.x,
      dy: y - origin.y,
      x,
      y,
      vx,
      vy,
    });

    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      const { axis = "both", threshold = 6 } = latest.current;
      const ax = Math.abs(e.clientX - start.x);
      const ay = Math.abs(e.clientY - start.y);
      if (!dragging) {
        const along = axis === "x" ? ax : axis === "y" ? ay : Math.hypot(ax, ay);
        const across = axis === "x" ? ay : axis === "y" ? ax : 0;
        if (across > threshold && across > along) return finish(e, true);
        if (along < threshold) return;
        dragging = true;
        // Measure from here so nothing jumps by the threshold distance.
        origin = { x: e.clientX, y: e.clientY };
        el.setPointerCapture?.(id);
        latest.current.onStart?.(info(e.clientX, e.clientY));
      }
      history.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
      history = history.filter((p) => e.timeStamp - p.t < 100);
      latest.current.onMove?.(info(e.clientX, e.clientY));
    };

    const finish = (e: PointerEvent, abandoned = false) => {
      if (e.pointerId !== id) return;
      cleanup.current?.();
      if (!dragging) {
        if (abandoned) latest.current.onCancel?.();
        else latest.current.onTap?.(info(e.clientX, e.clientY));
        return;
      }
      // A pause before release means the throw carried no momentum.
      const recent = history.filter((p) => e.timeStamp - p.t < 100);
      const first = recent[0];
      const end = recent[recent.length - 1];
      const dt = first && end ? (end.t - first.t) / 1000 : 0;
      const vx = dt > 0.008 ? (end.x - first.x) / dt : 0;
      const vy = dt > 0.008 ? (end.y - first.y) / dt : 0;
      latest.current.onEnd?.(info(e.clientX, e.clientY, vx, vy));
    };
    const up = (e: PointerEvent) => finish(e);
    const cancel = (e: PointerEvent) => finish(e, true);

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    cleanup.current = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      cleanup.current = null;
    };
    latest.current.onPress?.(info(start.x, start.y), event.nativeEvent);
  };

  return { onPointerDown };
}

/**
 * Browsers ignore `touch-action` on shapes inside an SVG, so the page would
 * scroll under a finger dragging one. Put this on a container and it honours
 * the drag-x, drag-y and drag-both classes of anything within it.
 */
export function useTouchDrags(container: RefObject<Element | null>) {
  useEffect(() => {
    const el = container.current;
    if (!el) return;
    let from = { x: 0, y: 0 };
    let hold: boolean | null = null;
    const start = (event: Event) => {
      const { touches } = event as TouchEvent;
      from = { x: touches[0].clientX, y: touches[0].clientY };
      hold = null;
    };
    const move = (event: Event) => {
      const { touches, target } = event as TouchEvent;
      if (hold === null) {
        const handle = (target as Element).closest(".drag-x, .drag-y, .drag-both");
        const across =
          Math.abs(touches[0].clientX - from.x) > Math.abs(touches[0].clientY - from.y);
        // Decided once, on the first movement, as native scrolling does.
        hold =
          !!handle &&
          (handle.classList.contains("drag-both") ||
            handle.classList.contains("drag-x") === across);
      }
      if (hold && event.cancelable) event.preventDefault();
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
    };
  }, [container]);
}

/** Convert a viewport point to an SVG element's own viewBox units. */
export function svgPoint(svg: SVGSVGElement, clientX: number, clientY: number) {
  const matrix = svg.getScreenCTM();
  if (!matrix) return { x: 0, y: 0 };
  const p = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
  return { x: p.x, y: p.y };
}

/** CSS px per viewBox unit, for converting drag distances and velocities. */
export const svgScale = (svg: SVGSVGElement) => svg.getScreenCTM()?.a || 1;

/** Next value for a slider key press, or null if the key does nothing. */
export function sliderKey(
  key: string,
  value: number,
  { min, max, step }: { min: number; max: number; step: number },
): number | null {
  const next =
    key === "ArrowRight" || key === "ArrowUp"
      ? value + step
      : key === "ArrowLeft" || key === "ArrowDown"
        ? value - step
        : key === "PageUp"
          ? value + step * 5
          : key === "PageDown"
            ? value - step * 5
            : key === "Home"
              ? min
              : key === "End"
                ? max
                : null;
  return next === null ? null : Math.min(max, Math.max(min, next));
}
