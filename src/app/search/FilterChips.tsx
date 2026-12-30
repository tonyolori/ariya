"use client";

import { RouteLine } from "@/components/RouteLine";
import { inkFor } from "@/lib/category-ink";
import { chipsFor, type WireFilters } from "@/lib/search-chips";

/**
 * The understood filters as stops on one line, each removable. The line takes the ink of the
 * first category it found, and is dashed when keyword search stood in for smart search.
 */
export function FilterChips({
  filters,
  fallback,
  onRemove,
  busy,
}: {
  filters: WireFilters;
  fallback: boolean;
  onRemove: (chipId: string) => void;
  busy: boolean;
}) {
  const stops = chipsFor(filters);
  const color = filters.categories[0] ? inkFor(filters.categories[0]).ink : "#e63946";
  return <RouteLine stops={stops} dashed={fallback} color={color} onRemove={onRemove} disabled={busy} />;
}
