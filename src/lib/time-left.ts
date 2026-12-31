const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/** How long a demo sandbox has left, in plain words: "about 23 hours", "12 minutes". */
export function timeLeft(expiresAt: Date, now = new Date()): string {
  const left = expiresAt.getTime() - now.getTime();
  if (left >= 2 * HOUR_MS) return `about ${Math.round(left / HOUR_MS)} hours`;
  if (left >= HOUR_MS) return "about an hour";
  const minutes = Math.floor(left / MINUTE_MS);
  if (minutes >= 1) return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  return "less than a minute";
}

/** The same, for a small phone's header: "22h", "45m", "<1m". */
export function shortTimeLeft(expiresAt: Date, now = new Date()): string {
  const left = expiresAt.getTime() - now.getTime();
  if (left >= HOUR_MS) return `${Math.round(left / HOUR_MS)}h`;
  const minutes = Math.floor(left / MINUTE_MS);
  return minutes >= 1 ? `${minutes}m` : "<1m";
}
