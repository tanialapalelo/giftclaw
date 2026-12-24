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
      <polyline
        points={[
          [3, 3],
          [8.6, 8.6],
          [9.2, 15],
          [6.4, 18.6],
        ]
          .map(([px, py]) => `${px! * side},${py}`)
          .join(" ")}
        fill="none"
        stroke="var(--metal-deep)"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={side * 8.6} cy="8.6" r="1.1" fill="var(--metal)" />
    </g>
  );

  return (
    <>
      {/* Carriage: rides the rail, only ever sideways */}
      <div
        className="absolute left-0 top-0 z-50"
        style={{ transform: `translate(${x}cqw, 0cqw)`, transition: move }}
      >
        <div className="h-[4cqw] w-[13cqw] -translate-x-1/2 rounded-b-[1cqw] bg-metal-deep" />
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
          <rect
            x="-0.5"
            y="-100"
            width="1"
            height="101"
            fill="var(--metal-deep)"
          />
          {finger(-1)}
          {finger(1)}
          <rect
            x="-5"
            y="0"
            width="10"
            height="5"
            rx="1.6"
            fill="var(--metal)"
          />
          <rect
            x="-5"
            y="3.4"
            width="10"
            height="1.6"
            rx="0.8"
            fill="var(--metal-deep)"
          />
        </svg>
      </div>
    </>
  );
}
