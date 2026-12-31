// Aggregates of recent searches for the public /insights page. Never any query text, and no
// row per visitor: every figure here is a count, a share or a percentile over the window.
import { and, gte, lte, sql, type SQL } from "drizzle-orm";

import { AREAS, CATEGORIES, type Area, type Category } from "@/lib/constants";
import { db } from "@/server/db/client";
import { searchLogs } from "@/server/db/schema";

/** What answered a search. "unknown" is a row logged before answers were labelled. */
export type AnswerKindCount = "model" | "cache" | "filters" | "keyword" | "unknown";

/** Why keyword search answered, grouped the way the page explains them. */
export type FallbackGroup = "limits" | "timeouts" | "unavailable";

export type Ranked<T extends string> = { name: T; count: number; rank: number };

export type Insights = {
  /** Every logged search in the window, typed or a filter change. */
  searches: number;
  /** Distinct hashed addresses behind them. */
  visitors: number;
  /** Searches typed into the box, not filter changes on the results. */
  typed: number;
  kinds: Record<AnswerKindCount, number>;
  /** Searches that needed the model: those it answered and those keywords answered instead. */
  neededModel: number;
  fallbacks: number;
  /** fallbacks / neededModel, 0 to 1; 0 when none needed it. */
  fallbackRate: number;
  fallbackReasons: Record<FallbackGroup, number>;
  /** Answer times of searches the model answered. Null when there were none. */
  modelP50Ms: number | null;
  modelP95Ms: number | null;
  /** Typical time for answers that never reached the model: cache repeats and filter changes. */
  otherP50Ms: number | null;
  /** The top five typed-search names, ties included, so a list can run past five. */
  topAreas: Ranked<Area>[];
  topCategories: Ranked<Category>[];
  /** How many different names were asked for, to say "top 5 of N". */
  areasNamed: number;
  categoriesNamed: number;
  /** Typed searches that named no area, or no category. */
  noArea: number;
  noCategory: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const TOP = 5;

const GROUP: Record<string, FallbackGroup> = {
  ip_limit: "limits",
  daily_budget: "limits",
  rate_limited: "limits",
  deadline: "timeouts",
  timeout: "timeouts",
  invalid_output: "unavailable",
  unavailable: "unavailable",
};

/** A filter change on the results; rows from before the column read as typed. */
const isEdit = sql`coalesce(${searchLogs.isEdit}, false)`;

/** The allowed names each typed search in the window asked for in the filter list `field`. */
async function names<T extends string>(
  field: "areas" | "categories",
  allowed: readonly T[],
  inWindow: SQL,
): Promise<{ top: Ranked<T>[]; named: number; none: number }> {
  // Only names from the fixed lists come out, whatever a stored row holds.
  const list = sql`CASE WHEN jsonb_typeof(${searchLogs.parsed} -> ${field}) = 'array'
    THEN ${searchLogs.parsed} -> ${field} ELSE '[]'::jsonb END`;
  const allowedNames = sql`${sql.param([...allowed])}::text[]`;
  const typed = sql`${inWindow} AND NOT ${isEdit}`;
  const [{ rows }, { rows: none }] = await Promise.all([
    db.execute<{ name: T; count: number; rank: number }>(sql`
      SELECT name, count, rank::int FROM (
        SELECT name, count(DISTINCT ${searchLogs.id})::int AS count,
          rank() OVER (ORDER BY count(DISTINCT ${searchLogs.id}) DESC) AS rank
        FROM ${searchLogs} CROSS JOIN LATERAL jsonb_array_elements_text(${list}) AS name
        WHERE ${typed} AND name = ANY(${allowedNames})
        GROUP BY name
      ) ranked
      ORDER BY count DESC, name
    `),
    db.execute<{ none: number }>(sql`
      SELECT count(*)::int AS none FROM ${searchLogs}
      WHERE ${typed} AND NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements_text(${list}) AS name WHERE name = ANY(${allowedNames})
      )
    `),
  ]);
  return { top: rows.filter((row) => row.rank <= TOP), named: rows.length, none: none[0]?.none ?? 0 };
}

/** Searches over the `days` before `now`: volume, visitors, what answered, how fast, what was asked. */
export async function getInsights(days = 7, now = new Date()): Promise<Insights> {
  const since = new Date(now.getTime() - days * DAY_MS);
  // Both conditions are always present, so `and` never returns undefined here.
  const inWindow = and(gte(searchLogs.createdAt, since), lte(searchLogs.createdAt, now))!;
  const kind = searchLogs.answerKind;
  const percentile = (fraction: number, where: SQL) =>
    sql<number | null>`percentile_cont(${fraction}::float8) WITHIN GROUP (ORDER BY ${searchLogs.latencyMs}) FILTER (WHERE ${where})`;
  const counted = (where: SQL) => sql<number>`(count(*) FILTER (WHERE ${where}))::int`;

  const [[totals], { rows: reasons }, areas, categories] = await Promise.all([
    db
      .select({
        searches: sql<number>`count(*)::int`,
        visitors: sql<number>`count(DISTINCT ${searchLogs.ipHash})::int`,
        typed: counted(sql`NOT ${isEdit}`),
        model: counted(sql`${kind} = 'model'`),
        cache: counted(sql`${kind} = 'cache'`),
        filters: counted(sql`${kind} = 'filters'`),
        keyword: counted(sql`${kind} = 'keyword'`),
        unknown: counted(sql`${kind} IS NULL`),
        modelP50: percentile(0.5, sql`${kind} = 'model'`),
        modelP95: percentile(0.95, sql`${kind} = 'model'`),
        otherP50: percentile(0.5, sql`${kind} IN ('cache', 'filters')`),
      })
      .from(searchLogs)
      .where(inWindow),
    db.execute<{ reason: string | null; count: number }>(sql`
      SELECT ${searchLogs.fallbackReason} AS reason, count(*)::int AS count FROM ${searchLogs}
      WHERE ${inWindow} AND ${kind} = 'keyword'
      GROUP BY 1
    `),
    names("areas", AREAS, inWindow),
    names("categories", CATEGORIES, inWindow),
  ]);

  const fallbackReasons: Record<FallbackGroup, number> = { limits: 0, timeouts: 0, unavailable: 0 };
  for (const { reason, count } of reasons) fallbackReasons[GROUP[reason ?? ""] ?? "unavailable"] += count;

  const neededModel = totals.model + totals.keyword;
  const round = (ms: number | null) => (ms === null ? null : Math.round(ms));
  return {
    searches: totals.searches,
    visitors: totals.visitors,
    typed: totals.typed,
    kinds: {
      model: totals.model,
      cache: totals.cache,
      filters: totals.filters,
      keyword: totals.keyword,
      unknown: totals.unknown,
    },
    neededModel,
    fallbacks: totals.keyword,
    fallbackRate: neededModel ? totals.keyword / neededModel : 0,
    fallbackReasons,
    modelP50Ms: round(totals.modelP50),
    modelP95Ms: round(totals.modelP95),
    otherP50Ms: round(totals.otherP50),
    topAreas: areas.top,
    topCategories: categories.top,
    areasNamed: areas.named,
    categoriesNamed: categories.named,
    noArea: areas.none,
    noCategory: categories.none,
  };
}

/** Below this many, a share or a slow-end percentile says more about one search than about search. */
export const MIN_SAMPLE = 20;

/**
 * Which figures have enough behind them to show: p50 from the first model answer, p95 from
 * MIN_SAMPLE of them, and the fallback share from MIN_SAMPLE searches that needed the model.
 */
export function figuresShown({ kinds, neededModel }: Pick<Insights, "kinds" | "neededModel">) {
  return { p50: kinds.model > 0, p95: kinds.model >= MIN_SAMPLE, fallback: neededModel >= MIN_SAMPLE };
}
