import { sql } from "drizzle-orm";

import { db } from "@/server/db/client";
import { rateCounters } from "@/server/db/schema";

/**
 * Counts one use of `key` and says whether it is within `limit` for the current window.
 * Windows are aligned to the epoch, so a daily window starts at midnight UTC.
 */
export async function hit(
  key: string,
  limit: number,
  windowSeconds: number,
  now = new Date(),
): Promise<{ allowed: boolean; remaining: number }> {
  const windowMs = windowSeconds * 1000;
  const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
  // One statement, so concurrent callers cannot both take the last place.
  const [{ count }] = await db
    .insert(rateCounters)
    .values({ key, windowStart, count: 1 })
    .onConflictDoUpdate({
      target: [rateCounters.key, rateCounters.windowStart],
      set: { count: sql`${rateCounters.count} + 1` },
    })
    .returning({ count: rateCounters.count });
  return { allowed: count <= limit, remaining: Math.max(0, limit - count) };
}
