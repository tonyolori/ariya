const parts = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Lagos",
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** The pieces of a ticket-stub date, in Lagos time: "Fri", "2", "Jan", "19:00". */
export function lagosDateParts(date: Date | string) {
  const found = Object.fromEntries(
    parts.formatToParts(new Date(date)).map(({ type, value }) => [type, value]),
  );
  return {
    weekday: found.weekday,
    day: found.day,
    month: found.month,
    time: `${found.hour}:${found.minute}`,
  };
}

const lagosDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Lagos",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const DAY_MS = 24 * 60 * 60 * 1000;
const EVENING_HOUR = 18;

/**
 * "Tonight" (today from 18:00), "Today" or "Tomorrow" in Lagos, else null: within two days
 * people plan by the word, not the date.
 */
export function relativeDay(date: Date | string, now: Date): "Today" | "Tonight" | "Tomorrow" | null {
  const when = new Date(date);
  const day = lagosDay.format(when);
  if (day === lagosDay.format(now)) {
    return Number(lagosDateParts(when).time.slice(0, 2)) >= EVENING_HOUR ? "Tonight" : "Today";
  }
  return day === lagosDay.format(new Date(now.getTime() + DAY_MS)) ? "Tomorrow" : null;
}

/**
 * "Fri 2 Jan · 19:00", or "Tonight · 20:00" within two days: the date line on cards. Pass a null
 * `now` for the date alone, on anything kept past today, such as the saved ticket picture.
 */
export function cardDate(date: Date | string, now: Date | null = new Date()): string {
  const { weekday, day, month, time } = lagosDateParts(date);
  return `${(now && relativeDay(date, now)) ?? `${weekday} ${day} ${month}`} · ${time}`;
}

/** "Fri 2 Jan": the date alone. */
export function shortDay(date: Date | string): string {
  const { weekday, day, month } = lagosDateParts(date);
  return `${weekday} ${day} ${month}`;
}

const long = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Lagos",
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

/** "Friday 2 January 2032", in Lagos. */
export function longDate(date: Date | string): string {
  return long.format(new Date(date)).replace(",", "");
}

/** "20:00 – 00:00", in Lagos. */
export function timeRange(start: Date | string, end: Date | string): string {
  return `${lagosDateParts(start).time} – ${lagosDateParts(end).time}`;
}
