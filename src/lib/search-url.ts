import type { WireFilters } from "@/lib/search-chips";

/**
 * A search's state in the home page's address, so Back, refresh and a shared link bring back
 * the line as the visitor left it. `?q=` alone asks for a fresh read of the sentence. With
 * `edited=1` the stops are given in full and the results start from them, without asking the
 * model to read the sentence again.
 */

export type SearchSort = "best" | "soonest" | "price";

export const SORTS: Record<SearchSort, string> = {
  best: "Best match",
  soonest: "Soonest",
  price: "Lowest price",
};

export type SearchState = { filters?: WireFilters; sort: SearchSort };

/** Generous bounds: the search route sanitises again, these only keep a pasted link sane. */
const MAX_LIST = 12;
const MAX_TEXT = 200;
const MAX_KOBO = 1_000_000_000;

function isoOrUndefined(value: string | null): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

const list = (params: URLSearchParams, key: string) =>
  [...new Set(params.getAll(key).map((value) => value.trim()).filter(Boolean))].slice(0, MAX_LIST);

export function readSearchState(params: URLSearchParams): SearchState {
  const sortParam = params.get("sort");
  const sort: SearchSort = sortParam === "soonest" || sortParam === "price" ? sortParam : "best";
  if (params.get("edited") !== "1") return { sort };

  const filters: WireFilters = {
    areas: list(params, "area"),
    categories: list(params, "cat"),
    freeOnly: params.get("free") === "1",
    freeText: (params.get("words") ?? "").slice(0, MAX_TEXT),
  };
  const dateFrom = isoOrUndefined(params.get("from"));
  const dateTo = isoOrUndefined(params.get("to"));
  if (dateFrom) filters.dateFrom = dateFrom;
  if (dateTo) filters.dateTo = dateTo;
  const max = Number(params.get("max") ?? Number.NaN);
  if (params.has("max") && Number.isInteger(max) && max >= 0 && max <= MAX_KOBO) filters.maxPriceKobo = max;
  return { filters, sort };
}

/** The home page's address for `query`, with the stops when they were edited and the sort. */
export function searchHref(query: string, state: Partial<SearchState> = {}): string {
  const params = new URLSearchParams({ q: query });
  const { filters, sort = "best" } = state;
  if (filters) {
    params.set("edited", "1");
    for (const area of filters.areas) params.append("area", area);
    for (const category of filters.categories) params.append("cat", category);
    if (filters.dateFrom) params.set("from", filters.dateFrom);
    if (filters.dateTo) params.set("to", filters.dateTo);
    if (filters.maxPriceKobo !== undefined) params.set("max", String(filters.maxPriceKobo));
    if (filters.freeOnly) params.set("free", "1");
    if (filters.freeText) params.set("words", filters.freeText);
  }
  if (sort !== "best") params.set("sort", sort);
  return `/?${params.toString()}`;
}
