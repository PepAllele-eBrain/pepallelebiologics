import { Component, type ReactNode } from "react";

/** If a drawing cannot load, say so in its place and keep the page working. */
export default class FigureBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <p className="flex h-full items-center justify-center p-8 text-center text-ink-2">
        This drawing could not load. Reload the page to try again.
      </p>
    );
  }
}
