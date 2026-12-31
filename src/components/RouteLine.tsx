import { CloseIcon } from "@/components/icons";
import { cssColor } from "@/lib/palette";

export type RouteStop = { id: string; label: string; changeable?: boolean };

/**
 * What Ariya understood, drawn as a route: each filter is a stop on one line, with a station
 * between stops. Solid for smart search, dashed when keyword search stood in. With `onChange`,
 * a changeable stop's label is a button that opens its choices; with `onRemove`, each stop has
 * a remove button. While `busy` both stay focusable (aria-disabled) and the caller ignores them.
 */
export function RouteLine({
  stops,
  dashed = false,
  color = cssColor("scarlet"),
  onRemove,
  onChange,
  changing,
  choicesId,
  busy = false,
}: {
  stops: RouteStop[];
  dashed?: boolean;
  /** The line's ink, as a CSS colour. */
  color?: string;
  onRemove?: (id: string) => void;
  onChange?: (id: string) => void;
  /** The stop whose choices are open. */
  changing?: string;
  /** The id of the choices panel, for aria-controls. */
  choicesId?: string;
  busy?: boolean;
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
          <span className="num flex h-[1.875rem] items-center gap-1.5 rounded-pill border-[1.5px] border-night bg-white pr-1.5 text-sm font-semibold whitespace-nowrap text-ink">
            {onChange && stop.changeable ? (
              <button
                type="button"
                data-stop-change={stop.id}
                onClick={() => onChange(stop.id)}
                aria-expanded={changing === stop.id}
                aria-controls={changing === stop.id ? choicesId : undefined}
                aria-disabled={busy || undefined}
                className="-my-px h-[1.875rem] rounded-l-pill pl-3 underline decoration-ink/30 decoration-dotted underline-offset-3 hover:decoration-current aria-expanded:decoration-solid"
              >
                <span className="sr-only">Change </span>
                {stop.label}
              </button>
            ) : (
              <span className="pl-3">{stop.label}</span>
            )}
            {onRemove && (
              <button
                type="button"
                data-stop-remove={stop.id}
                onClick={() => onRemove(stop.id)}
                aria-disabled={busy || undefined}
                // A 24px circle with a 44px touch target: the before box reaches 10px past it on
                // every side, short of the 26px station before the next stop.
                className="relative -my-1 grid size-6 place-items-center rounded-full text-scarlet-text transition-colors before:absolute before:-inset-2.5 before:content-[''] hover:bg-scarlet-wash aria-disabled:opacity-50"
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
