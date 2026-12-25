// The claw, drawn in stage units around its hub at (0, 0). The fingers swing
// from the shoulders and, when closed, reach the sides of a 15-unit box.
export function Claw({
  x,
  y,
  open,
  move,
}: {
  x: number;
  y: number;
  open: boolean;
  /** CSS transition shared with the prize so the two travel together */
  move: string;
}) {
  const finger = (side: -1 | 1) => (
    <g
      style={{
        transform: `rotate(${open ? side * -24 : 0}deg)`,
        transformOrigin: `${side * 3}px 3px`,
        transition: "transform 300ms cubic-bezier(0.2, 0.7, 0.2, 1)",
      }}
    >
      <g transform={`scale(${side} 1)`} fill="none" strokeLinecap="round">
        <path
          d="M3 3C8 5 9.8 10 8.6 15.4Q8 18.4 5.6 18"
          stroke="var(--finger)"
          strokeWidth="1.8"
        />
        <path
          d="M4.2 3.8C8 6 9.2 10 8.4 14.4"
          stroke="#fff"
          strokeOpacity="0.4"
          strokeWidth="0.5"
        />
      </g>
    </g>
  );

  return (
    <>
      {/* Carriage: rides the rail, only ever sideways */}
      <div
        className="absolute left-0 top-0 z-50"
        style={{ transform: `translate(${x}cqw, 0cqw)`, transition: move }}
      >
        <div className="h-[4cqw] w-[13cqw] -translate-x-1/2 rounded-b-[1cqw] bg-rod" />
      </div>

      <div
        data-testid="claw"
        className="absolute left-0 top-0 z-40"
        style={{ transform: `translate(${x}cqw, ${y}cqw)`, transition: move }}
      >
        <svg
          viewBox="-14 0 28 20"
          className="absolute left-0 top-0 h-[20cqw] w-[28cqw] max-w-none -translate-x-1/2 overflow-visible"
          aria-hidden="true"
        >
          {/* Cable: longer than the stage, which clips whatever sticks out */}
          <rect x="-0.5" y="-100" width="1" height="101" fill="var(--rod)" />
          {/* Middle prong, ends where the bow of a held box begins */}
          <path
            d="M0 4V8.4"
            stroke="var(--finger)"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          {finger(-1)}
          {finger(1)}
          <rect x="-5" y="0" width="10" height="5" rx="1.6" fill="var(--rod)" />
          <rect
            x="-5"
            y="3.4"
            width="10"
            height="1.6"
            rx="0.8"
            fill="#000"
            opacity="0.25"
          />
        </svg>
      </div>
    </>
  );
}
