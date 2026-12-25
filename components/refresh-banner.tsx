// Brief visible confirmation that a focus-triggered refresh just happened.
// Always mounted so opacity can transition smoothly in both directions
// instead of popping in/out.
export function RefreshBanner({ show }: { show: boolean }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-hidden={!show}
      className={`pointer-events-none fixed left-1/2 top-4 z-50 -translate-x-1/2 rounded-lg bg-ink px-4 py-2 text-sm font-medium text-page transition-opacity duration-500 ${
        show ? "opacity-100" : "opacity-0"
      }`}
    >
      Updated
    </div>
  );
}
