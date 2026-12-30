// Aggregates of recent searches for the public /insights page. Never any query text.
import { and, gte, lte, sql, type SQL } from "drizzle-orm";

import { AREAS, CATEGORIES, type Area, type Category } from "@/lib/constants";
import { db } from "@/server/db/client";
import { searchLogs } from "@/server/db/schema";

export type Insights = {
  searches: number;
  /** Share of searches, 0 to 1, that used keyword search; 0 when there were none. */
  fallbackRate: number;
  /** Null when there were no searches. */
  p50Ms: number | null;
  p95Ms: number | null;
  topAreas: { area: Area; count: number }[];
  topCategories: { category: Category; count: number }[];
};

const DAY_MS = 24 * 60 * 60 * 1000;
const TOP = 5;

/** How many searches in the window asked for each allowed name in the filter list `field`. */
async function topNames<T extends string>(
  field: "areas" | "categories",
  allowed: readonly T[],
  inWindow: SQL,
): Promise<{ name: T; count: number }[]> {
  // Only names from the fixed lists come out, whatever a stored row holds.
  const list = sql`CASE WHEN jsonb_typeof(${searchLogs.parsed} -> ${field}) = 'array'
    THEN ${searchLogs.parsed} -> ${field} ELSE '[]'::jsonb END`;
  const { rows } = await db.execute<{ name: T; count: number }>(sql`
    SELECT name, count(DISTINCT ${searchLogs.id})::int AS count
    FROM ${searchLogs} CROSS JOIN LATERAL jsonb_array_elements_text(${list}) AS name
    WHERE ${inWindow} AND name = ANY(${sql.param([...allowed])}::text[])
    GROUP BY name
    ORDER BY count DESC, name
    LIMIT ${TOP}
  `);
  return rows;
}

/** Searches over the `days` before `now`: volume, fallback share, latency and what was asked. */
export async function getInsights(days = 7, now = new Date()): Promise<Insights> {
  const since = new Date(now.getTime() - days * DAY_MS);
  // Both conditions are always present, so `and` never returns undefined here.
  const inWindow = and(gte(searchLogs.createdAt, since), lte(searchLogs.createdAt, now))!;
  const percentile = (fraction: number) =>
    sql<number | null>`percentile_cont(${fraction}::float8) WITHIN GROUP (ORDER BY ${searchLogs.latencyMs})`;

  const [[totals], areas, categories] = await Promise.all([
    db
      .select({
        searches: sql<number>`count(*)::int`,
        fallbacks: sql<number>`(count(*) FILTER (WHERE ${searchLogs.path} = 'fallback'))::int`,
        p50: percentile(0.5),
        p95: percentile(0.95),
      })
      .from(searchLogs)
      .where(inWindow),
    topNames("areas", AREAS, inWindow),
    topNames("categories", CATEGORIES, inWindow),
  ]);

  const round = (ms: number | null) => (ms === null ? null : Math.round(ms));
  return {
    searches: totals.searches,
    fallbackRate: totals.searches ? totals.fallbacks / totals.searches : 0,
    p50Ms: round(totals.p50),
    p95Ms: round(totals.p95),
    topAreas: areas.map(({ name, count }) => ({ area: name, count })),
    topCategories: categories.map(({ name, count }) => ({ category: name, count })),
  };
}
