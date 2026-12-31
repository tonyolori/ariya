import { lagosDayRange } from "@/lib/time";

/** The days people plan a Lagos night by, for the browse filter and the day stop's choices. */
export const DAY_PRESETS = [
  { id: "tonight", label: "Tonight" },
  { id: "tomorrow", label: "Tomorrow" },
  { id: "this_weekend", label: "This weekend" },
  { id: "week", label: "Next 7 days" },
] as const;

export type DayPreset = (typeof DAY_PRESETS)[number]["id"];

const DAY_MS = 24 * 60 * 60 * 1000;

export function isDayPreset(value: unknown): value is DayPreset {
  return DAY_PRESETS.some((preset) => preset.id === value);
}

/** The preset's range, end exclusive. "Next 7 days" is the rest of today and the six after it. */
export function presetRange(preset: DayPreset, now: Date): { from: Date; to: Date } {
  if (preset === "week") {
    const today = lagosDayRange(now, "today");
    return { from: now, to: new Date(today.to.getTime() + 6 * DAY_MS) };
  }
  return lagosDayRange(now, preset);
}

const LAGOS_OFFSET_MS = 60 * 60 * 1000;
const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "2027-01-08": the Lagos calendar date of `date`, for a link to that day's events. */
export function lagosDateKey(date: Date): string {
  return new Date(date.getTime() + LAGOS_OFFSET_MS).toISOString().slice(0, 10);
}

/** The Lagos day a "2027-01-08" key names, end exclusive; null for anything else. */
export function lagosDateRange(key: unknown): { from: Date; to: Date } | null {
  const match = typeof key === "string" ? DATE_KEY.exec(key) : null;
  if (!match) return null;
  const [, year, month, day] = match.map(Number);
  const from = new Date(Date.UTC(year, month - 1, day) - LAGOS_OFFSET_MS);
  // Date.UTC rolls 2027-02-31 over to March; a key that isn't a real date is refused.
  if (lagosDateKey(from) !== key) return null;
  return { from, to: new Date(from.getTime() + DAY_MS) };
}
