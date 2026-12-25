export function LoadingBar({ label, hint }: { label: string; hint?: string }) {
  return (
    <div role="status">
      <p className="pixel-h2">{label}</p>
      {hint && <p className="mt-1 text-ink-2">{hint}</p>}
      <div className="mt-4 h-4 overflow-hidden border-2 border-line bg-surface">
        <div className="h-full w-1/3 animate-sweep bg-accent" />
      </div>
    </div>
  );
}
