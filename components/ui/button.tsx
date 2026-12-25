import Link from "next/link";

const BASE =
  "inline-flex min-h-12 items-center justify-center gap-2 px-5 py-2 text-center transition-[background-color,filter] duration-100 disabled:cursor-not-allowed disabled:opacity-50";

const PIXEL = "bevel font-display text-xs leading-relaxed uppercase";

const VARIANTS = {
  primary: `${PIXEL} bg-accent text-accent-ink hover:brightness-110`,
  secondary: `${PIXEL} bg-field text-ink hover:brightness-110`,
  quiet:
    "font-medium text-ink-2 underline decoration-line decoration-2 underline-offset-4 hover:text-ink",
  danger: `${PIXEL} bg-surface text-danger hover:brightness-110`,
  dangerSolid: `${PIXEL} bg-danger text-page`,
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
