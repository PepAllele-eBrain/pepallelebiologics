/**
 * Run `restore` once, when the current press ends in any way. `useDrag` stays
 * silent when a press is abandoned (it went across the axis, or the browser
 * took over to scroll), and anything frozen on press still has to be let go.
 */
export function afterPress(restore: () => void) {
  const done = () => {
    window.removeEventListener("pointerup", done);
    window.removeEventListener("pointercancel", done);
    restore();
  };
  window.addEventListener("pointerup", done);
  window.addEventListener("pointercancel", done);
}
