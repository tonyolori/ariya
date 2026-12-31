export type DaySpec =
  | "today"
  | "tonight"
  | "tomorrow"
  | "this_weekend"
  | "next_weekend"
  /**
   * 0 = Sunday. Plain, the next one from today on (today included). With `next`, that day in
   * the following Monday-to-Sunday week, as with next_weekend: "next Friday" on a Wednesday
   * is nine days away, and on a Friday a week away.
   */
  | { weekday: 0 | 1 | 2 | 3 | 4 | 5 | 6; next?: boolean };

// Lagos is UTC+1 all year: no DST.
const LAGOS_OFFSET_HOURS = 1;
const DAY_MS = 24 * 60 * 60 * 1000;
const FRIDAY = 5;
const EVENING_HOUR = 18;

const lagosDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "Africa/Lagos",
  year: "numeric",
  month: "numeric",
  day: "numeric",
});

const lagosDateTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Lagos",
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** Such as "Friday, 4 January 2030 at 19:00". */
export function formatLagosDateTime(date: Date): string {
  return lagosDateTime.format(date);
}

export function lagosDayRange(now: Date, spec: DaySpec): { from: Date; to: Date } {
  const parts = Object.fromEntries(
    lagosDate.formatToParts(now).map(({ type, value }) => [type, Number(value)]),
  );
  const { year, month, day } = parts;

  /** The instant of `hour`:00 Lagos time, `days` days after the Lagos date of `now`. */
  const at = (days: number, hour = 0) =>
    new Date(Date.UTC(year, month - 1, day + days, hour - LAGOS_OFFSET_HOURS));
  const notBeforeNow = (date: Date) => (date > now ? date : now);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();

  switch (spec) {
    case "today":
      return { from: now, to: at(1) };
    case "tonight":
      return { from: notBeforeNow(at(0, EVENING_HOUR)), to: at(1) };
    case "tomorrow":
      return { from: at(1), to: at(2) };
    case "this_weekend":
    case "next_weekend": {
      // Weeks run Monday to Sunday, so on Saturday and Sunday Friday is behind us.
      const friday = FRIDAY - (weekday || 7) + (spec === "next_weekend" ? 7 : 0);
      return {
        from: notBeforeNow(at(friday, EVENING_HOUR)),
        to: new Date(at(friday + 3).getTime() - 1),
      };
    }
    default: {
      // Monday-first positions, so a week runs Monday (0) to Sunday (6).
      const mondayFirst = (day: number) => (day + 6) % 7;
      const days = spec.next
        ? mondayFirst(spec.weekday) - mondayFirst(weekday) + 7
        : (spec.weekday - weekday + 7) % 7;
      return { from: notBeforeNow(at(days)), to: at(days + 1) };
    }
  }
}

/** Adds whole weeks to `startsAt` until it is at least `minLeadDays` after `now`. */
export function rollForwardWeeks(startsAt: Date, now: Date, minLeadDays: number): Date {
  const behind = now.getTime() + minLeadDays * DAY_MS - startsAt.getTime();
  const weeks = Math.max(0, Math.ceil(behind / (7 * DAY_MS)));
  return new Date(startsAt.getTime() + weeks * 7 * DAY_MS);
}
