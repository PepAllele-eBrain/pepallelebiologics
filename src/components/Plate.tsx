import { useEffect, useRef, useState } from "react";
import { useDrag } from "../lib/drag";
import { SPRING, clamp, project, rubberband, useSpring } from "../lib/spring";

/** A place on the artwork: centre as a fraction of its size, and how close. */
export type View = { x: number; y: number; zoom: number };

type Props = {
  /** File name in public/courses. */
  name: string;
  title: string;
  view: View;
  /** Changes whenever a view is chosen, even the same one again. */
  visit: number;
  /** The visitor took the camera off the chosen view. */
  onExplore: () => void;
};

/* Artwork and frame are both 4:3, so zoom 1 shows all of it. */
const CLOSE = 2.2;
const FLIGHT = { damping: 1, response: 0.6 };

const limits = (zoom: number) => [0.5 / zoom, 1 - 0.5 / zoom] as const;

/**
 * Artwork seen through a camera. Press a spot to look closer and again to step
 * back, drag or throw it to look around, or choose a view to fly there from
 * wherever the camera is now.
 */
export default function Plate({ name, title, view, visit, onExplore }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const camera = useRef({ ...view });
  const from = useRef({ x: 0, y: 0 });

  const paint = () => {
    const { x, y, zoom } = camera.current;
    if (!picture.current) return;
    // Percentages are of the picture itself, so no measuring is needed.
    picture.current.style.transform = `translate(${50 - x * zoom * 100}%, ${50 - y * zoom * 100}%) scale(${zoom})`;
  };
  const x = useSpring(view.x, (v) => {
    camera.current.x = v;
    paint();
  });
  const y = useSpring(view.y, (v) => {
    camera.current.y = v;
    paint();
  });
  // Zoom moves in equal steps to the eye, so it is sprung as a logarithm.
  const zoom = useSpring(Math.log(view.zoom), (v) => {
    camera.current.zoom = Math.exp(v);
    paint();
  });

  const fly = (to: View) => {
    const edge = limits(to.zoom);
    if (to.zoom > 1.2) setNear(true);
    x.to(clamp(to.x, ...edge), { config: FLIGHT });
    y.to(clamp(to.y, ...edge), { config: FLIGHT });
    zoom.to(Math.log(to.zoom), { config: FLIGHT });
    if (frame.current) frame.current.style.cursor = to.zoom > 1.2 ? "" : "zoom-in";
  };

  useEffect(() => {
    fly(view);
    // `visit` is the trigger; the view it refers to arrives with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visit]);

  /** Artwork fractions covered by one CSS px at the current zoom. */
  const perPx = () => {
    const width = (frame.current?.clientWidth || 1) * camera.current.zoom;
    return { x: 1 / width, y: 1 / (width * 0.75) };
  };
  const soften = (value: number, [min, max]: readonly [number, number], unit: number) => {
    const past = value < min ? value - min : value > max ? value - max : 0;
    const size = frame.current?.clientWidth || 1;
    return clamp(value, min, max) + rubberband(past / unit, size) * unit;
  };
  const settle = (vx = 0, vy = 0) => {
    const unit = perPx();
    const edge = limits(camera.current.zoom);
    const glide = (velocity: number) => ({
      velocity,
      config: { damping: 1, response: 0.55 },
    });
    x.to(clamp(x.value - project(vx, 0.996) * unit.x, ...edge), glide(-vx * unit.x));
    y.to(clamp(y.value - project(vy, 0.996) * unit.y, ...edge), glide(-vy * unit.y));
  };

  const drag = useDrag({
    axis: "both",
    onPress: () => {
      x.stop();
      y.stop();
      zoom.stop();
      from.current = { x: x.value, y: y.value };
    },
    onStart: onExplore,
    onMove: ({ dx, dy }) => {
      const unit = perPx();
      const edge = limits(camera.current.zoom);
      x.set(soften(from.current.x - dx * unit.x, edge, unit.x));
      y.set(soften(from.current.y - dy * unit.y, edge, unit.y));
    },
    onEnd: ({ vx, vy }) => {
      zoom.to(zoom.target, { config: SPRING.ui });
      settle(vx, vy);
    },
    onTap: (at) => {
      const box = frame.current!.getBoundingClientRect();
      const unit = perPx();
      const close = zoom.target > Math.log(1.2);
      onExplore();
      fly({
        x: close ? 0.5 : x.value + (at.x - box.left - box.width / 2) * unit.x,
        y: close ? 0.5 : y.value + (at.y - box.top - box.height / 2) * unit.y,
        zoom: close ? 1 : CLOSE,
      });
    },
    onCancel: () => {
      zoom.to(zoom.target, { config: SPRING.ui });
      settle();
    },
  });

  const src = `/courses/${name}`;
  /* Fetch the sharper file only once someone looks closely. */
  const sizes = near ? "200vw" : "(min-width: 64rem) 45vw, 100vw";
  return (
    <div
      ref={frame}
      {...drag}
      className="grab drag-x relative h-full w-full overflow-hidden select-none"
    >
      <div ref={picture} className="absolute inset-x-0 top-0 aspect-[4/3] origin-top-left will-change-transform">
        <picture>
          <source
            type="image/avif"
            srcSet={`${src}-1200.avif 1200w, ${src}-2400.avif 2400w`}
            sizes={sizes}
          />
          <img
            src={`${src}-1200.webp`}
            srcSet={`${src}-1200.webp 1200w, ${src}-2400.webp 2400w`}
            sizes={sizes}
            alt={`Illustration for ${title}`}
            draggable={false}
            className="block h-full w-full"
          />
        </picture>
      </div>
    </div>
  );
}
