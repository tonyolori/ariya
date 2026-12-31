"use client";

import { RouteLine } from "@/components/RouteLine";
import { inkFor } from "@/lib/category-ink";
import { cssColor } from "@/lib/palette";
import { chipsFor, choicesFor, type WireFilters } from "@/lib/search-chips";

/**
 * The understood filters as stops on one line, each removable and, where there is something to
 * change it to, changeable. The line takes the ink of the first category it found, and is
 * dashed when keyword search stood in for smart search.
 */
export function FilterChips({
  filters,
  fallback,
  onRemove,
  onChange,
  changing,
  choicesId,
  busy,
}: {
  filters: WireFilters;
  fallback: boolean;
  onRemove: (chipId: string) => void;
  onChange: (chipId: string) => void;
  changing?: string;
  choicesId: string;
  busy: boolean;
}) {
  const stops = chipsFor(filters).map((chip) => ({
    ...chip,
    changeable: choicesFor(filters, chip.id).length > 0,
  }));
  const color = filters.categories[0] ? inkFor(filters.categories[0]).css.ink : cssColor("scarlet");
  return (
    <RouteLine
      stops={stops}
      dashed={fallback}
      color={color}
      onRemove={onRemove}
      onChange={onChange}
      changing={changing}
      choicesId={choicesId}
      busy={busy}
    />
  );
}
