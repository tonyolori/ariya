import { CloseIcon } from "@/components/icons";

export type RouteStop = { id: string; label: string };

/**
 * What Ariya understood, drawn as a route: each filter is a stop on one line, with a station
 * between stops. Solid for smart search, dashed when keyword search stood in.
 */
export function RouteLine({
  stops,
  dashed = false,
  color = "#e63946",
  onRemove,
  disabled = false,
}: {
  stops: RouteStop[];
  dashed?: boolean;
  /** The line's ink. */
  color?: string;
  onRemove?: (id: string) => void;
  disabled?: boolean;
}) {
  if (!stops.length) return null;
  return (
    <ul className="relative flex w-max items-center" aria-label="Filters">
      {/* The line itself runs behind every stop. */}
      <span
        className={`absolute inset-x-3.5 top-1/2 -mt-px ${dashed ? "border-t-2 border-dashed" : "h-0.5"}`}
        style={dashed ? { borderColor: color } : { background: color }}
        aria-hidden="true"
      />
      {stops.map((stop, index) => (
        <li key={stop.id} className="relative flex items-center">
          {index > 0 && (
            <span className="grid w-[1.625rem] place-items-center" aria-hidden="true">
              <span className="size-2.5 rounded-full border-2 bg-white" style={{ borderColor: color }} />
            </span>
          )}
          <span className="num flex h-[1.875rem] items-center gap-1.5 rounded-pill border-[1.5px] border-night bg-white pl-3 pr-1.5 text-sm font-semibold whitespace-nowrap text-ink">
            {stop.label}
            {onRemove && (
              <button
                type="button"
                onClick={() => onRemove(stop.id)}
                disabled={disabled}
                className="-my-1 grid size-6 place-items-center rounded-full text-scarlet-text transition-colors hover:bg-scarlet-wash disabled:opacity-50"
                aria-label={`Remove ${stop.label}`}
              >
                <CloseIcon size={13} />
              </button>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
