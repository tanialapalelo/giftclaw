import { TriangleAlert } from "lucide-react";

export function Notice({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div
      role="alert"
      className="flex gap-3 rounded-xl border border-danger/50 bg-surface p-4"
    >
      <TriangleAlert
        aria-hidden
        size={20}
        className="mt-0.5 shrink-0 text-danger"
      />
      <div className="space-y-1">
        <p className="font-semibold">{title}</p>
        {children && <div className="text-ink-2">{children}</div>}
      </div>
    </div>
  );
}
