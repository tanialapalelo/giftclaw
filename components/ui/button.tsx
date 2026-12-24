import Link from "next/link";

const BASE =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-5 py-2 text-base font-semibold transition-[background-color,transform,box-shadow] duration-100 disabled:cursor-not-allowed disabled:opacity-50";

const VARIANTS = {
  // A raised plastic button, like the ones on the cabinet
  primary:
    "bg-accent text-accent-ink shadow-[0_4px_0_var(--accent-deep)] active:not-disabled:translate-y-[3px] active:not-disabled:shadow-[0_1px_0_var(--accent-deep)]",
  secondary: "border border-line bg-surface text-ink hover:bg-field",
  quiet:
    "text-ink-2 underline decoration-line decoration-2 underline-offset-4 hover:text-ink",
  danger: "border border-danger text-danger hover:bg-danger/10",
  dangerSolid: "border border-danger bg-danger text-page",
} as const;

export type ButtonVariant = keyof typeof VARIANTS;

export function Button({
  variant = "primary",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
}) {
  return (
    <button
      type="button"
      className={`${BASE} ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}

export function ButtonLink({
  variant = "primary",
  className = "",
  ...props
}: React.ComponentProps<typeof Link> & { variant?: ButtonVariant }) {
  return (
    <Link className={`${BASE} ${VARIANTS[variant]} ${className}`} {...props} />
  );
}
