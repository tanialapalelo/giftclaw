const PAPERS = 8;

// A wrapped present. The paper follows the cabinet it is in, see --box-N in
// app/globals.css
export function PrizeBox({
  tone,
  emoji,
  className = "",
}: {
  tone: number;
  /** Shown on the front; leave out for a plain wrapped box */
  emoji?: string;
  className?: string;
}) {
  const n = tone % PAPERS;
  const ribbon = `var(--ribbon-${n})`;
  return (
    <svg viewBox="0 0 60 68" className={className} aria-hidden="true">
      <g fill={ribbon} stroke="#fff" strokeOpacity="0.6" strokeWidth="2">
        <circle cx="13" cy="9" r="7.5" />
        <circle cx="47" cy="9" r="7.5" />
        <circle cx="30" cy="9" r="6" />
      </g>
      <rect x="5" y="19" width="55" height="49" rx="4" opacity="0.3" />
      <rect
        x="3"
        y="17"
        width="52"
        height="48"
        rx="3"
        fill={`var(--box-${n})`}
        stroke={`var(--edge-${n})`}
        strokeWidth="5"
      />
      <g fill={ribbon} opacity="0.7">
        <rect x="24" y="19.5" width="10" height="43" />
        <rect x="5.5" y="36" width="47" height="10" />
      </g>
      <rect x="8" y="22" width="7" height="7" fill="#fff" opacity="0.55" />
      <path d="M46.5 19.5h6v43h-47v-6h41Z" opacity="0.1" />
      {emoji && (
        <text x="29" y="50" fontSize="25" textAnchor="middle">
          {emoji}
        </text>
      )}
    </svg>
  );
}
