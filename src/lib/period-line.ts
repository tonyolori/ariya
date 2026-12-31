// The window a page of figures covers, in Lagos time.

const lagos = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", ...options });
const dayOf = lagos({ weekday: "short", day: "numeric", month: "short" });
const yearOf = lagos({ year: "numeric" });
const clockOf = lagos({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** "Thu 24 Dec to Thu 31 Dec 2026, 00:28 Lagos time", with both years when they differ. */
export function periodLine(since: Date, now: Date): string {
  const sameYear = yearOf.format(since) === yearOf.format(now);
  const start = sameYear ? dayOf.format(since) : `${dayOf.format(since)} ${yearOf.format(since)}`;
  return `${start} to ${dayOf.format(now)} ${yearOf.format(now)}, ${clockOf.format(now)} Lagos time`;
}
