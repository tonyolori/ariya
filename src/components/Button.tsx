import type { ButtonHTMLAttributes } from "react";

export type ButtonVariant = "primary" | "outline" | "outline-night" | "quiet";
type ButtonSize = "lg" | "md" | "sm";

const VARIANTS: Record<ButtonVariant, string> = {
  // Amber with ink text: the one primary action on any screen.
  primary: "bg-amber text-night hover:bg-amber-press active:bg-amber-press font-extrabold",
  outline: "border border-ink text-ink hover:bg-ink hover:text-porcelain font-bold",
  "outline-night": "border border-porcelain/70 text-porcelain hover:bg-porcelain hover:text-night font-bold",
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
    "transition-colors duration-150 ease-out",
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
