import { AREAS, CATEGORIES, type Area, type Category } from "@/lib/constants";

export type SearchFilters = {
  dateFrom?: Date;
  /** Exclusive: events match when dateFrom <= startsAt < dateTo. */
  dateTo?: Date;
  areas: Area[];
  maxPriceKobo?: number;
  categories: Category[];
  freeOnly: boolean;
  freeText: string;
};

/** How far ahead a search can look. */
const SEARCH_WINDOW_DAYS = 120;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Prices are stored in a Postgres integer, and comparing against anything larger errors. */
const MAX_PRICE_KOBO = 2_147_483_647;

const known = <T extends string>(list: readonly T[], value: unknown): T[] =>
  Array.isArray(value) ? list.filter((item) => value.includes(item)) : [];

const validDate = (value: unknown): Date | undefined =>
  value instanceof Date && !Number.isNaN(value.getTime()) ? value : undefined;

function dateRange(rawFrom: unknown, rawTo: unknown, now: Date) {
  let from = validDate(rawFrom);
  let to = validDate(rawTo);
  if (from && to && to < from) [from, to] = [to, from];

  const latest = new Date(now.getTime() + SEARCH_WINDOW_DAYS * DAY_MS);
  // A range wholly outside the window would clamp to nothing and hide every event.
  if ((to && to <= now) || (from && from >= latest)) return {};

  return {
    ...(from && { dateFrom: from < now ? now : from }),
    ...(to && { dateTo: to > latest ? latest : to }),
  };
}

/** Keeps what makes sense in untrusted filters and drops the rest. Never throws. */
export function sanitizeFilters(raw: unknown, now: Date): SearchFilters {
  const input = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const price = input.maxPriceKobo;

  return {
    ...dateRange(input.dateFrom, input.dateTo, now),
    areas: known(AREAS, input.areas),
    ...(typeof price === "number" &&
      price >= 0 &&
      price <= MAX_PRICE_KOBO && { maxPriceKobo: Math.floor(price) }),
    categories: known(CATEGORIES, input.categories),
    freeOnly: input.freeOnly === true,
    freeText: typeof input.freeText === "string" ? input.freeText.trim() : "",
  };
}
