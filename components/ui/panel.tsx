export function Panel({
  className = "",
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={`rounded-xl border border-line bg-surface p-5 sm:p-6 ${className}`}
      {...props}
    />
  );
}
