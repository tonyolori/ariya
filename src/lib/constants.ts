export const AREAS = [
  "Lekki",
  "Victoria Island",
  "Ikoyi",
  "Yaba",
  "Ikeja",
  "Surulere",
  "Ajah",
  "Maryland",
  "Gbagada",
  "Festac",
] as const;

export type Area = (typeof AREAS)[number];

export const CATEGORIES = [
  "music",
  "comedy",
  "tech",
  "food",
  "art",
  "faith",
  "nightlife",
  "sports",
  "family",
] as const;

export type Category = (typeof CATEGORIES)[number];

// The global daily caps for model calls and email are set by env (see env.ts).
export const LIMITS = {
  holdTtlMinutes: 10,
  maxTicketsPerOrder: 10,
  maxActiveHoldsPerIp: 5,
  /** Free tickets confirm at once, so holds alone do not limit them. */
  freeTicketsPerIpPerDay: 10,
  paidTicketsPerIpPerDay: 20,
  searchesPerHourPerIp: 20,
  chipSearchesPerHourPerIp: 60,
  /** Every search, cached and keyword ones included. */
  allSearchesPerHourPerIp: 120,
  llmTimeoutMs: 4000,
  /** The most one search may take, model calls included; reasons are skipped past it. */
  searchDeadlineMs: 6000,
  searchCacheMinutes: 10,
  emailsPerHourPerIp: 3,
  sandboxTtlHours: 24,
  sandboxCreationsPerHourPerIp: 3,
  sandboxCreationsPerDay: 100,
  eventCreationsPerSandboxPerDay: 10,
  qrWindowSeconds: 30,
  /** How long the door has to take back a check-in made by mistake. */
  checkInUndoSeconds: 30,
  qrAcceptedPreviousWindows: 1,
  ipHashLength: 32,
  searchTextRetentionDays: 30,
  buyerNameMaxLength: 80,
} as const;
