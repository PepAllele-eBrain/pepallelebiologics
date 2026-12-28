import type { MouseEvent } from "react";

/**
 * Focus a control that was just grabbed, so the arrow keys carry on from there,
 * without starting a text selection next to the figure.
 */
export function focusQuietly(
  event: MouseEvent<Element>,
  target: Element | null = event.currentTarget,
) {
  event.preventDefault();
  (target as SVGElement | null)?.focus({
    preventScroll: true,
    focusVisible: false,
  } as FocusOptions);
}

/**
 * Keep the page still while a finger drags this handle. Browsers do not apply
 * `touch-action` reliably to shapes inside an SVG, so ask directly.
 */
export function holdPage(handle: Element) {
  const hold = (event: Event) => event.preventDefault();
  handle.addEventListener("touchstart", hold, { passive: false });
  return () => handle.removeEventListener("touchstart", hold);
}

/** Run `done` once, when the pointer that is down now is let go or cancelled. */
export function onLetGo(done: () => void) {
  const finish = () => {
    window.removeEventListener("pointerup", finish);
    window.removeEventListener("pointercancel", finish);
    done();
  };
  window.addEventListener("pointerup", finish);
  window.addEventListener("pointercancel", finish);
}
