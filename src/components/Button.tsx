import type { ButtonHTMLAttributes } from "react";

export type ButtonVariant = "primary" | "outline" | "outline-night" | "quiet";
type ButtonSize = "lg" | "md" | "sm";

const VARIANTS: Record<ButtonVariant, string> = {
  // Amber with ink text: the one primary action on any screen.
  // A lit top edge, a lift and a warm shadow on hover, and a press that gives a little.
  primary:
    "bg-amber text-night font-extrabold shadow-[inset_0_1px_0_rgb(255_255_255/0.4),0_1px_2px_rgb(6_9_19/0.18)] hover:bg-amber-press hover:-translate-y-px hover:shadow-[inset_0_1px_0_rgb(255_255_255/0.4),0_12px_24px_-12px_rgb(220_162_0/0.75)] active:translate-y-0 active:scale-[0.98] active:bg-amber-press",
  outline: "border border-ink text-ink hover:bg-ink hover:text-porcelain font-bold active:scale-[0.98]",
  "outline-night":
    "border border-porcelain/45 bg-porcelain/[0.04] text-porcelain hover:border-porcelain hover:bg-porcelain hover:text-night font-bold active:scale-[0.98]",
  quiet: "text-ink underline decoration-ink/35 underline-offset-3 hover:decoration-current font-semibold",
};

const SIZES: Record<ButtonSize, string> = {
  lg: "h-12 px-7 text-base",
  md: "h-10 px-[1.125rem] text-sm",
  sm: "h-8 px-3.5 text-sm",
};

/** Classes for anything that should look like a button, a link included. */
export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "md"): string {
  return [
    "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap",
    variant === "quiet" ? "" : "rounded-pill",
    "transition-[color,background-color,border-color,box-shadow,transform,scale,translate] duration-200 ease-out",
    "disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
    VARIANTS[variant],
    variant === "quiet" ? "" : SIZES[size],
  ].join(" ");
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
};

export function Button({ variant, size, className = "", type = "button", ...props }: ButtonProps) {
  return <button type={type} className={`${buttonClass(variant, size)} ${className}`} {...props} />;
}
