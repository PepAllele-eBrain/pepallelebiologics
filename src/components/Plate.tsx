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
  /** Top of the part worth showing, as a fraction of the artwork's height. */
  top: number;
  onExplore: () => void;
};

/* The artwork is 2:3 and the frame 4:3, so at zoom 1 half its height shows. */
const HALF = { x: 0.5, y: 0.25 };

/**
 * Artwork larger than its frame, seen through a camera. Drag or throw it to
 * look around; choosing a view flies there from wherever the camera is now.
 */
export default function Plate({ name, title, view, visit, top, onExplore }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const camera = useRef({ ...view });
  const from = useRef({ x: 0, y: 0 });

  const paint = () => {
    const { x, y, zoom } = camera.current;
    if (!picture.current) return;
    // Percentages are of the picture itself, so no measuring is needed.
    picture.current.style.transform = `translate(${50 - x * zoom * 100}%, ${25 - y * zoom * 100}%) scale(${zoom})`;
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

  const limits = (z: number) => ({
    x: [HALF.x / z, 1 - HALF.x / z] as const,
    y: [top + HALF.y / z, 1 - HALF.y / z] as const,
  });

  useEffect(() => {
    const edge = limits(view.zoom);
    const flight = { damping: 1, response: 0.6 };
    if (view.zoom > 1.2) setNear(true);
    x.to(clamp(view.x, ...edge.x), { config: flight });
    y.to(clamp(view.y, ...edge.y), { config: flight });
    zoom.to(Math.log(view.zoom), { config: flight });
    // `visit` is the trigger; the view it refers to arrives with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visit]);

  /** Artwork fractions covered by one CSS px at the current zoom. */
  const perPx = () => {
    const width = (frame.current?.clientWidth || 1) * camera.current.zoom;
    return { x: 1 / width, y: 1 / (width * 1.5) };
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
    x.to(clamp(x.value - project(vx, 0.996) * unit.x, ...edge.x), glide(-vx * unit.x));
    y.to(clamp(y.value - project(vy, 0.996) * unit.y, ...edge.y), glide(-vy * unit.y));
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
      x.set(soften(from.current.x - dx * unit.x, edge.x, unit.x));
      y.set(soften(from.current.y - dy * unit.y, edge.y, unit.y));
    },
    onEnd: ({ vx, vy }) => {
      zoom.to(zoom.target, { config: SPRING.ui });
      settle(vx, vy);
    },
    onTap: () => {
      zoom.to(zoom.target, { config: SPRING.ui });
      settle();
    },
    onCancel: () => {
      zoom.to(zoom.target, { config: SPRING.ui });
      settle();
    },
  });

  const src = `/courses/${name}-embedded-1`;
  /* Fetch the sharper file only once someone looks closely. */
  const sizes = near ? "200vw" : "(min-width: 64rem) 45vw, 100vw";
  return (
    <div
      ref={frame}
      {...drag}
      className="grab drag-x relative h-full w-full overflow-hidden select-none"
    >
      <div ref={picture} className="absolute inset-x-0 top-0 aspect-[2/3] origin-top-left will-change-transform">
        <picture>
          <source
            type="image/avif"
            srcSet={`${src}.avif 1024w, ${src}@2x.avif 2048w`}
            sizes={sizes}
          />
          <img
            src={`${src}.webp`}
            srcSet={`${src}.webp 1024w, ${src}@2x.webp 2048w`}
            sizes={sizes}
            alt={`Illustration for ${title}`}
            draggable={false}
            className="block h-full w-full contrast-[1.08] grayscale"
          />
        </picture>
      </div>
    </div>
  );
}
