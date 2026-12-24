// Wrapping paper: box, lid (a step darker) and a ribbon that stands out on it
const PAPERS = [
  { box: "#e4574a", lid: "#c94236", ribbon: "#f6b93b" },
  { box: "#2f8fa3", lid: "#23788a", ribbon: "#f2805f" },
  { box: "#f2b233", lid: "#d99a1d", ribbon: "#b13a4a" },
  { box: "#4a9b62", lid: "#3b8351", ribbon: "#f0c03e" },
  { box: "#7a68b8", lid: "#6553a1", ribbon: "#f08fae" },
  { box: "#ef8f7a", lid: "#d97661", ribbon: "#2f8fa3" },
  { box: "#3f62b5", lid: "#33519b", ribbon: "#f2b233" },
  { box: "#d66a9a", lid: "#bd5485", ribbon: "#6553a1" },
];

export function PrizeBox({
  tone,
  emoji,
  className = "",
}: {
  tone: number;
  /** Shown on the round sticker; leave out for a plain wrapped box */
  emoji?: string;
  className?: string;
}) {
  const paper = PAPERS[tone % PAPERS.length]!;
  return (
    <svg viewBox="0 0 60 68" className={className} aria-hidden="true">
      <g fill="none" stroke={paper.ribbon} strokeWidth="5">
        <path d="M30 13C22 1 9 3 12 9c2 4 11 5 18 4Z" />
        <path d="M30 13C38 1 51 3 48 9c-2 4-11 5-18 4Z" />
      </g>
      <rect x="4" y="22" width="52" height="46" rx="3" fill={paper.box} />
      <path d="M48 22h8v43a3 3 0 0 1-3 3h-5Z" fill={paper.lid} />
      <rect x="26" y="22" width="8" height="46" fill={paper.ribbon} />
      <rect x="1" y="13" width="58" height="12" rx="3" fill={paper.lid} />
      <rect x="26" y="13" width="8" height="12" fill={paper.ribbon} />
      <rect x="4" y="25" width="52" height="2" opacity="0.14" />
      <circle cx="30" cy="13" r="4.5" fill={paper.ribbon} />
      {emoji && (
        <>
          <circle cx="30" cy="46" r="16" fill="#fffdf7" />
          <text x="30" y="53" fontSize="20" textAnchor="middle">
            {emoji}
          </text>
        </>
      )}
    </svg>
  );
}
