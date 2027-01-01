import type { ReactNode } from "react";

import { cssColor } from "@/lib/palette";

/** A small filled label: Smart search, Keyword search, statuses. */
export function Badge({
  dot,
  tone = "night",
  children,
}: {
  /** A coloured station dot before the label. */
  dot?: string;
  tone?: "night" | "porcelain" | "line";
  children: ReactNode;
}) {
  const tones = {
    night: "bg-night text-porcelain",
    porcelain: "bg-porcelain text-night",
    line: "border border-line-2 bg-white text-ink-2",
  };
  return (
    <span
      className={`inline-flex h-[1.375rem] shrink-0 items-center gap-1.5 rounded-pill px-2.5 text-xs font-bold ${tones[tone]}`}
    >
      {dot && <span className="size-1.5 rounded-full" style={{ background: dot }} aria-hidden="true" />}
      {children}
    </span>
  );
}

/** Every sandbox-owned event carries this: nobody else can see it. */
export function PrivateBadge({ onNight = false }: { onNight?: boolean }) {
  return (
    <Badge tone={onNight ? "porcelain" : "night"} dot={cssColor("amber")}>
      Only you can see this
    </Badge>
  );
}

/** Shown only when the availability rule says under a tenth is left. */
export function SellingFast({ onNight = false }: { onNight?: boolean }) {
  return (
    <span
      className={
        onNight
          ? "inline-flex h-[1.625rem] items-center gap-[0.4375rem] rounded-pill border border-night-3 bg-night-2 px-[0.6875rem] text-sm font-bold text-porcelain"
          : "inline-flex items-center gap-1.5 text-xs font-bold text-ink-2"
      }
    >
      <span className="size-[0.4375rem] shrink-0 rounded-full bg-scarlet motion-safe:animate-pulse-dot" aria-hidden="true" />
      Selling fast
    </span>
  );
}
