import {
  LOGO_LINKS,
  LOGO_NODES,
  LOGO_VIEWBOX,
  LOGO_WORDMARK,
} from "../lib/logo";

/** One-colour logo. Takes its colour from the surrounding text. */
export default function Logo({ className }: { className?: string }) {
  return (
    <svg
      viewBox={LOGO_VIEWBOX}
      className={className}
      fill="currentColor"
      role="img"
      aria-label="Pep Allele Biologics"
    >
      {LOGO_LINKS.map(([a, b]) => (
        <line
          key={`${a}-${b}`}
          x1={LOGO_NODES[a][0]}
          y1={LOGO_NODES[a][1]}
          x2={LOGO_NODES[b][0]}
          y2={LOGO_NODES[b][1]}
          stroke="currentColor"
          strokeWidth="18"
        />
      ))}
      {LOGO_NODES.map(([cx, cy, r]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} />
      ))}
      <path fillRule="evenodd" d={LOGO_WORDMARK} />
    </svg>
  );
}
