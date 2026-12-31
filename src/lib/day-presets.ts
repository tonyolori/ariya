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
