/** How many upcoming events the home page shows under the search. */
export const UPCOMING_ON_HOME = 9;

/**
 * The first `count` events not already on screen (the featured event, the search hits), in
 * their order, with sold-out events after every one still on sale. Fetch at least `count`
 * more than could be excluded, so the grid stays full.
 */
export function upcomingExcept<T extends { id: string; soldOut?: boolean }>(
  events: readonly T[],
  exclude: Iterable<string>,
  count: number,
): T[] {
  const shown = new Set(exclude);
  return events
    .filter((event) => !shown.has(event.id))
    .toSorted((a, b) => Number(Boolean(a.soldOut)) - Number(Boolean(b.soldOut)))
    .slice(0, count);
}
