import { AREAS, CATEGORIES } from "@/lib/constants";
import { DAY_PRESETS, isDayPreset, presetRange } from "@/lib/day-presets";
import { formatNaira } from "@/lib/format";

/** SearchFilters as JSON carries them: dates are ISO strings. */
export type WireFilters = {
  dateFrom?: string;
  /** Exclusive. */
  dateTo?: string;
  areas: string[];
  maxPriceKobo?: number;
  categories: string[];
  freeOnly: boolean;
  freeText: string;
};

export type Chip = { id: string; label: string };

const lagosDay = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Lagos",
  weekday: "short",
  day: "numeric",
  month: "short",
});

const day = (iso: string) => lagosDay.format(new Date(iso)).replace(",", "");
/** The range end is exclusive, so its last day is the one just before it. */
const lastDay = (iso: string) => day(new Date(new Date(iso).getTime() - 1).toISOString());

function dateLabel({ dateFrom, dateTo }: WireFilters): string | null {
  if (dateFrom && dateTo) {
    const first = day(dateFrom);
    const last = lastDay(dateTo);
    return first === last ? first : `${first} – ${last}`;
  }
  if (dateFrom) return `From ${day(dateFrom)}`;
  if (dateTo) return `Until ${lastDay(dateTo)}`;
  return null;
}

const capitalise = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/** One removable chip per filter the search read from the query. Free text has none. */
export function chipsFor(filters: WireFilters): Chip[] {
  const chips: Chip[] = filters.areas.map((area) => ({ id: `area:${area}`, label: area }));
  const date = dateLabel(filters);
  if (date) chips.push({ id: "date", label: date });
  if (filters.maxPriceKobo !== undefined) {
    const price = filters.maxPriceKobo;
    chips.push({ id: "price", label: priceLabel(price) });
  }
  for (const category of filters.categories) {
    chips.push({ id: `category:${category}`, label: capitalise(category) });
  }
  if (filters.freeOnly) chips.push({ id: "free", label: "Free only" });
  return chips;
}

/** The filters to search again with once a chip is removed. */
export function withoutChip(filters: WireFilters, chipId: string): WireFilters {
  const { dateFrom, dateTo, maxPriceKobo, ...rest } = filters;
  const next: WireFilters = {
    ...rest,
    ...(dateFrom !== undefined && { dateFrom }),
    ...(dateTo !== undefined && { dateTo }),
    ...(maxPriceKobo !== undefined && { maxPriceKobo }),
  };
  const colon = chipId.indexOf(":");
  const kind = colon < 0 ? chipId : chipId.slice(0, colon);
  const value = colon < 0 ? "" : chipId.slice(colon + 1);
  switch (kind) {
    case "area":
      return { ...next, areas: next.areas.filter((area) => area !== value) };
    case "category":
      return { ...next, categories: next.categories.filter((category) => category !== value) };
    case "date": {
      const undated = { ...next };
      delete undated.dateFrom;
      delete undated.dateTo;
      return undated;
    }
    case "price": {
      const uncapped = { ...next };
      delete uncapped.maxPriceKobo;
      return uncapped;
    }
    case "free":
      return { ...next, freeOnly: false };
    default:
      return next;
  }
}

/** What a stop can be changed to: other areas, days, budgets or categories. */
export type Choice = { id: string; label: string };

/** Budgets in kobo, the caps people say most often. */
export const PRICE_PRESETS = [0, 500_000, 1_000_000, 2_000_000, 5_000_000] as const;

const priceLabel = (kobo: number) => (kobo === 0 ? "Free" : `Up to ${formatNaira(kobo)}`);

/** The choices for one stop, leaving out what the line already has. Free only has none. */
export function choicesFor(filters: WireFilters, chipId: string): Choice[] {
  const [kind] = chipId.split(":");
  switch (kind) {
    case "area":
      return AREAS.filter((area) => !filters.areas.includes(area)).map((area) => ({ id: area, label: area }));
    case "category":
      return CATEGORIES.filter((category) => !filters.categories.includes(category)).map((category) => ({
        id: category,
        label: capitalise(category),
      }));
    case "date":
      return DAY_PRESETS.map(({ id, label }) => ({ id, label }));
    case "price":
      return PRICE_PRESETS.filter((kobo) => kobo !== filters.maxPriceKobo).map((kobo) => ({
        id: String(kobo),
        label: priceLabel(kobo),
      }));
    default:
      return [];
  }
}

/** The filters with one stop changed to `choiceId`, one of `choicesFor`'s ids. */
export function withChoice(filters: WireFilters, chipId: string, choiceId: string, now: Date): WireFilters {
  const colon = chipId.indexOf(":");
  const kind = colon < 0 ? chipId : chipId.slice(0, colon);
  const value = colon < 0 ? "" : chipId.slice(colon + 1);
  switch (kind) {
    case "area":
      return { ...filters, areas: filters.areas.map((area) => (area === value ? choiceId : area)) };
    case "category":
      return {
        ...filters,
        categories: filters.categories.map((category) => (category === value ? choiceId : category)),
      };
    case "date": {
      if (!isDayPreset(choiceId)) return filters;
      const { from, to } = presetRange(choiceId, now);
      return { ...filters, dateFrom: from.toISOString(), dateTo: to.toISOString() };
    }
    case "price": {
      const kobo = Number(choiceId);
      if (!Number.isInteger(kobo) || kobo < 0) return filters;
      return { ...filters, maxPriceKobo: kobo };
    }
    default:
      return filters;
  }
}
