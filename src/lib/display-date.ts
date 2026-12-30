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

/** "Fri 2 Jan · 19:00": the date line on cards and the hero. */
export function cardDate(date: Date | string): string {
  const { weekday, day, month, time } = lagosDateParts(date);
  return `${weekday} ${day} ${month} · ${time}`;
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
