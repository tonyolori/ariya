"use client";

import { useRef, useState, type FormEvent } from "react";

import { buttonClass, type ButtonVariant } from "@/components/Button";

export const DEMO_LABEL = "Try the organizer demo";

/**
 * Starts a demo sandbox. A plain form post, so it works without JavaScript; with it, the button
 * says it is working and a second press is ignored, since each press can use up one of the
 * address's three demos an hour.
 */
export function DemoButton({
  variant = "outline-night",
  size = "md",
  className = "",
}: {
  variant?: ButtonVariant;
  size?: "lg" | "md";
  className?: string;
}) {
  const [pending, setPending] = useState(false);
  const sent = useRef(false);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    if (sent.current) {
      event.preventDefault();
      return;
    }
    sent.current = true;
    setPending(true);
  }

  return (
    <form action="/api/demo" method="post" onSubmit={onSubmit} className={className}>
      <button
        type="submit"
        aria-disabled={pending || undefined}
        className={`${buttonClass(variant, size)} ${className ? "w-full" : ""}`}
      >
        {pending ? "Opening your demo…" : DEMO_LABEL}
      </button>
    </form>
  );
}
