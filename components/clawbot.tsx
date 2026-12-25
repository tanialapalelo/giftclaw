const SPRITE = [
  "...A....A...",
  "...AA..AA...",
  ".....AA.....",
  "..BBBBBBBB..",
  ".BBBBBBBBBB.",
  ".BBEEBBEEBB.",
  ".BBEEBBEEBB.",
  ".BBBBBBBBBB.",
  ".BBBEEEEBBB.",
  "..BBBBBBBB..",
];
const INK: Record<string, string> = {
  A: "var(--finger)",
  B: "var(--accent)",
  E: "var(--page)",
};

// CLAWBOT, the machine's mascot: a robot head with a claw for an antenna
export function Clawbot({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 12 10"
      className={className}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {SPRITE.flatMap((row, y) =>
        [...row].map(
          (cell, x) =>
            INK[cell] && (
              <rect
                key={`${x}-${y}`}
                x={x}
                y={y}
                width="1"
                height="1"
                fill={INK[cell]}
              />
            )
        )
      )}
    </svg>
  );
}
