import { createHash } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";

import { LIMITS } from "@/lib/constants";
import { env } from "@/lib/env";
import { db } from "@/server/db/client";
import { searchCache, searchLogs } from "@/server/db/schema";
import { getLLM, LLMError, withTimeout } from "@/server/llm/provider";
import { hit } from "@/server/ratelimit";
import { sanitizeFilters, type SearchFilters } from "@/server/search/filters";
import { parseQuery, parseQueryFallback } from "@/server/search/parse";
import { groundedReasons } from "@/server/search/reasons";
import { hybridSearch, keywordSearch, type EventHit, type Viewer } from "@/server/search/retrieve";

export type SearchResult = {
  path: "smart" | "fallback";
  filters: SearchFilters;
  hits: (EventHit & { reason?: string })[];
  notice?: string;
};

type SearchInput = {
  query: string;
  ipHash: string;
  viewer: Viewer;
  now?: Date;
  /** Filters the visitor has already seen and edited: only retrieval is re-run. */
  skipLLM?: { filters: SearchFilters };
};

const FALLBACK_NOTICE = "Smart search is resting; showing keyword results.";
export const RESULT_LIMIT = 10;
const HOUR_SECONDS = 60 * 60;
const DAY_SECONDS = 24 * HOUR_SECONDS;

const lagosDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" });

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/** Postgres rejects null bytes in text. */
const stripNulls = (text: string) => text.replaceAll("\u0000", "");

const normalise = (query: string) =>
  stripNulls(query).trim().replace(/\s+/g, " ").toLowerCase();

/** A sandbox sees its own events, so it must not share cached results with anyone else. */
function resultKey(query: string, viewer: Viewer, now: Date): string {
  return sha256(`${query}${lagosDate.format(now)}${viewer.sandboxId ?? ""}`);
}

async function readCache(key: string, now: Date): Promise<unknown> {
  const [row] = await db
    .select({ value: searchCache.value })
    .from(searchCache)
    .where(and(eq(searchCache.key, key), gt(searchCache.expiresAt, now)));
  return row?.value;
}

async function writeCache(key: string, value: unknown, now: Date): Promise<void> {
  const expiresAt = new Date(now.getTime() + LIMITS.searchCacheMinutes * 60_000);
  await db
    .insert(searchCache)
    .values({ key, value, expiresAt })
    .onConflictDoUpdate({ target: searchCache.key, set: { value, expiresAt } });
}

/** A result as it comes back from jsonb, with its dates turned into strings. */
function revive({ filters, hits }: SearchResult): SearchResult {
  const { dateFrom, dateTo } = filters;
  return {
    path: "smart",
    filters: {
      ...filters,
      ...(dateFrom && { dateFrom: new Date(dateFrom) }),
      ...(dateTo && { dateTo: new Date(dateTo) }),
    },
    hits: hits.map((found) => ({ ...found, startsAt: new Date(found.startsAt) })),
  };
}

/** Keyed by the text alone: an embedding does not depend on who asked or when. */
const embeddingKey = (text: string) => `emb:${sha256(text)}`;

async function embedQuery(text: string): Promise<number[]> {
  const [vector] = await withTimeout(getLLM().embed([text], "query"), LIMITS.llmTimeoutMs);
  if (!vector?.length) throw new LLMError("invalid_output");
  return vector;
}

async function fallback(filters: SearchFilters, viewer: Viewer, now: Date): Promise<SearchResult> {
  let hits = await keywordSearch(filters, viewer, RESULT_LIMIT, now);
  // Every word must match, so a descriptive phrase often finds nothing.
  if (!hits.length && filters.freeText) {
    hits = await keywordSearch({ ...filters, freeText: "" }, viewer, RESULT_LIMIT, now);
  }
  return { path: "fallback", filters, hits, notice: FALLBACK_NOTICE };
}

/** The per-IP limit goes first, so a blocked visitor cannot use up everyone's daily cap. */
async function withinLimits(ipHash: string, now: Date): Promise<boolean> {
  const perIp = await hit(`search:ip:${ipHash}`, LIMITS.searchesPerHourPerIp, HOUR_SECONDS, now);
  if (!perIp.allowed) return false;
  return (await hit("search:daily", env.SEARCH_DAILY_CAP, DAY_SECONDS, now)).allowed;
}

async function smartSearch(
  query: string,
  { ipHash, viewer }: SearchInput,
  now: Date,
): Promise<SearchResult> {
  const key = resultKey(query, viewer, now);
  const cached = await readCache(key, now);
  if (cached) return revive(cached as SearchResult);

  const keywordFallback = () => fallback(parseQueryFallback(query, now), viewer, now);
  if (!(await withinLimits(ipHash, now))) return keywordFallback();

  let filters: SearchFilters;
  let embedding: number[] | undefined;
  try {
    const parsed = await parseQuery(query, now);
    filters = { ...parsed, freeText: stripNulls(parsed.freeText) };
    if (filters.freeText) embedding = await embedQuery(filters.freeText);
  } catch (error) {
    if (!(error instanceof LLMError)) throw error;
    console.warn(`Smart search fell back: ${error.kind}`);
    return keywordFallback();
  }

  const hits = await hybridSearch(filters, embedding ?? null, viewer, RESULT_LIMIT, now);
  const reasons = await groundedReasons(query, hits);
  const result: SearchResult = {
    path: "smart",
    filters,
    hits: hits.map((found) => {
      const reason = reasons.get(found.id);
      return reason ? { ...found, reason } : found;
    }),
  };
  await writeCache(key, result, now);
  // Removing a filter chip searches the same free text again.
  if (embedding) await writeCache(embeddingKey(filters.freeText), embedding, now);
  return result;
}

/** Retrieval for edited filters. It may pay for an embedding, so it has its own per-IP limit. */
async function filteredSearch(
  given: SearchFilters,
  { ipHash, viewer }: SearchInput,
  now: Date,
): Promise<SearchResult> {
  const sanitised = sanitizeFilters(given, now);
  const filters = { ...sanitised, freeText: stripNulls(sanitised.freeText) };

  // With no free text there is nothing to pay for, so nothing to limit.
  let embedding: number[] | undefined;
  if (filters.freeText) {
    // The same free text comes back with every chip change, and reusing its embedding is free.
    const key = embeddingKey(filters.freeText);
    embedding = (await readCache(key, now)) as number[] | undefined;
    if (!embedding) {
      const limit = LIMITS.chipSearchesPerHourPerIp;
      const { allowed } = await hit(`search:chip:${ipHash}`, limit, HOUR_SECONDS, now);
      if (!allowed) return fallback(filters, viewer, now);
      try {
        embedding = await embedQuery(filters.freeText);
      } catch (error) {
        if (!(error instanceof LLMError)) throw error;
        console.warn(`Filtered search fell back: ${error.kind}`);
        return fallback(filters, viewer, now);
      }
      await writeCache(key, embedding, now);
    }
  }

  const hits = await hybridSearch(filters, embedding ?? null, viewer, RESULT_LIMIT, now);
  return { path: "smart", filters, hits };
}

async function logSearch(
  { query, ipHash }: SearchInput,
  { path, filters, hits }: SearchResult,
  latencyMs: number,
): Promise<void> {
  try {
    await db.insert(searchLogs).values({
      query: stripNulls(query),
      parsed: filters,
      path,
      latencyMs,
      resultIds: hits.map((found) => found.id),
      ipHash,
    });
  } catch (error) {
    console.error("Could not log search", error);
  }
}

/** Smart search when the limits and the model allow it, keyword search when they do not. */
export async function searchEvents(input: SearchInput): Promise<SearchResult> {
  const started = performance.now();
  const now = input.now ?? new Date();
  const result = input.skipLLM
    ? await filteredSearch(input.skipLLM.filters, input, now)
    : await smartSearch(normalise(input.query), input, now);
  await logSearch(input, result, Math.round(performance.now() - started));
  return result;
}
