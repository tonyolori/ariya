/**
 * Sold over capacity, drawn in the event's line ink on a porcelain track. Decorative: the figures
 * beside it say the same thing in words.
 */
export function SoldBar({
  part,
  whole,
  ink,
  onNight = false,
  className = "",
}: {
  part: number;
  whole: number;
  ink: string;
  onNight?: boolean;
  className?: string;
}) {
  const share = whole > 0 ? Math.min(1, part / whole) : 0;
  return (
    <span
      aria-hidden="true"
      className={`block h-1.5 overflow-hidden rounded-pill ${onNight ? "bg-night-3" : "bg-porcelain ring-1 ring-line ring-inset"} ${className}`}
    >
      <span
        className="block h-full rounded-pill"
        // A sale of one still shows.
        style={{ width: share > 0 ? `max(${share * 100}%, 0.375rem)` : 0, background: ink }}
      />
    </span>
  );
}
