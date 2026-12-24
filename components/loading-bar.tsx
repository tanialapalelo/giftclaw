export function LoadingBar({ label, hint }: { label: string; hint?: string }) {
  return (
    <div role="status">
      <p className="font-display text-2xl">{label}</p>
      {hint && <p className="mt-1 text-ink-2">{hint}</p>}
      <div className="mt-4 h-3 overflow-hidden rounded-full bg-line">
        <div className="h-full w-1/3 animate-sweep rounded-full bg-cab" />
      </div>
    </div>
  );
}
