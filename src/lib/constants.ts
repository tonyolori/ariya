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

// The global daily caps for smart search and email are set by env (see env.ts).
export const LIMITS = {
  holdTtlMinutes: 10,
  maxTicketsPerOrder: 10,
  maxActiveHoldsPerIp: 5,
  searchesPerHourPerIp: 20,
  chipSearchesPerHourPerIp: 60,
  llmTimeoutMs: 4000,
  searchCacheMinutes: 10,
  emailsPerHourPerIp: 3,
  sandboxTtlHours: 24,
  sandboxCreationsPerHourPerIp: 3,
  eventCreationsPerSandboxPerDay: 10,
  qrWindowSeconds: 30,
  qrAcceptedPreviousWindows: 1,
  ipHashLength: 32,
  searchTextRetentionDays: 30,
  buyerNameMaxLength: 80,
} as const;
