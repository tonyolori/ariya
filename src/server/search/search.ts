import { createHash } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";

import { LIMITS } from "@/lib/constants";
import { db } from "@/server/db/client";
import { searchCache, searchLogs } from "@/server/db/schema";
import { LimitError } from "@/server/errors";
import { spendModelCall } from "@/server/llm/budget";
import { getLLM, LLMError, withTimeout, type LLMErrorKind } from "@/server/llm/provider";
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

/**
 * What answered a search, for /insights. `model`: the model was called for it. `cache`: a
 * repeat served from the result cache. `filters`: an edit that needed no model call (no free
 * text, or its embedding was cached). `keyword`: the model could not be used.
 */
export type AnswerKind = "model" | "cache" | "filters" | "keyword";
/** Why a search fell back to keywords. */
export type FallbackReason = "ip_limit" | "daily_budget" | "deadline" | LLMErrorKind;

type Outcome = { result: SearchResult; kind: AnswerKind; fallbackReason?: FallbackReason };

type SearchInput = {
  query: string;
  ipHash: string;
  viewer: Viewer;
  now?: Date;
  /** Filters the visitor has already seen and edited: only retrieval is re-run. */
  skipLLM?: { filters: SearchFilters };
  /** The whole search's time budget. Tests shorten it. */
  deadlineMs?: number;
};

const FALLBACK_NOTICE = "Smart search is resting; showing keyword results.";
export const RESULT_LIMIT = 10;
const HOUR_SECONDS = 60 * 60;
/** Reasons are only worth asking for with this much of the search's budget left. */
const MIN_REASONS_MS = 500;

/** Milliseconds left of a search's budget, never more than one model call's timeout. */
type Clock = () => number;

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

async function embedQuery(text: string, timeoutMs: number): Promise<number[]> {
  const [vector] = await withTimeout(getLLM().embed([text], "query"), timeoutMs);
  if (!vector?.length) throw new LLMError("invalid_output");
  return vector;
}

async function fallback(
  filters: SearchFilters,
  viewer: Viewer,
  now: Date,
  fallbackReason: FallbackReason,
): Promise<Outcome> {
  let hits = await keywordSearch(filters, viewer, RESULT_LIMIT, now);
  // Every word must match, so a descriptive phrase often finds nothing.
  if (!hits.length && filters.freeText) {
    hits = await keywordSearch({ ...filters, freeText: "" }, viewer, RESULT_LIMIT, now);
  }
  return {
    result: { path: "fallback", filters, hits, notice: FALLBACK_NOTICE },
    kind: "keyword",
    fallbackReason,
  };
}

const reasonOf = (error: unknown): FallbackReason => {
  if (!(error instanceof LLMError)) throw error;
  return error.kind;
};

/** What the provider said, for the logs: its status and message, never the request. */
function describeCause(error: unknown): string {
  const cause = error instanceof Error ? error.cause : undefined;
  if (!(cause instanceof Error)) return "";
  const status = "status" in cause ? ` ${String(cause.status)}` : "";
  return ` (${cause.name}${status}: ${cause.message.slice(0, 300)})`;
}

/**
 * Embeds the query text and caches the vector, or says why it could not. The call is paid for
 * from the site's daily allowance.
 */
async function embedAndCache(
  freeText: string,
  now: Date,
  left: Clock,
): Promise<{ embedding: number[] } | { reason: FallbackReason }> {
  if (left() <= 0) return { reason: "deadline" };
  if (!(await spendModelCall(now))) return { reason: "daily_budget" };
  let embedding: number[];
  try {
    embedding = await embedQuery(freeText, left());
  } catch (error) {
    const reason = reasonOf(error);
    console.warn(`Query embedding failed: ${reason}${describeCause(error)}`);
    return { reason };
  }
  // Removing a filter chip searches the same free text again.
  await writeCache(embeddingKey(freeText), embedding, now);
  return { embedding };
}

async function smartSearch(
  query: string,
  { ipHash, viewer }: SearchInput,
  now: Date,
  left: Clock,
): Promise<Outcome> {
  const key = resultKey(query, viewer, now);
  const cached = await readCache(key, now);
  if (cached) return { result: revive(cached as SearchResult), kind: "cache" };

  const keywordFallback = (reason: FallbackReason) =>
    fallback(parseQueryFallback(query, now), viewer, now, reason);
  // The per-IP limit goes first, so a blocked visitor cannot use up everyone's daily allowance.
  const perIp = await hit(`search:ip:${ipHash}`, LIMITS.searchesPerHourPerIp, HOUR_SECONDS, now);
  if (!perIp.allowed) return keywordFallback("ip_limit");
  if (!(await spendModelCall(now))) return keywordFallback("daily_budget");

  let filters: SearchFilters;
  try {
    const parsed = await parseQuery(query, now, left());
    filters = { ...parsed, freeText: stripNulls(parsed.freeText) };
  } catch (error) {
    const reason = reasonOf(error);
    console.warn(`Smart search fell back: ${reason}${describeCause(error)}`);
    return keywordFallback(reason);
  }

  let embedding: number[] | undefined;
  if (filters.freeText) {
    const found = await embedAndCache(filters.freeText, now, left);
    if ("reason" in found) {
      console.warn(`Smart search fell back: ${found.reason}`);
      // The parse was good: keep its filters and rank by keywords instead.
      return fallback(filters, viewer, now, found.reason);
    }
    embedding = found.embedding;
  }

  const hits = await hybridSearch(filters, embedding ?? null, viewer, RESULT_LIMIT, now);
  // Reasons are optional: skipped when time or the daily allowance has run out.
  const reasons =
    hits.length && left() >= MIN_REASONS_MS && (await spendModelCall(now))
      ? await groundedReasons(query, hits, left())
      : new Map<string, string>();
  const result: SearchResult = {
    path: "smart",
    filters,
    hits: hits.map((found) => {
      const reason = reasons.get(found.id);
      return reason ? { ...found, reason } : found;
    }),
  };
  await writeCache(key, result, now);
  return { result, kind: "model" };
}

/** Retrieval for edited filters. It may pay for an embedding, so it has its own per-IP limit. */
async function filteredSearch(
  given: SearchFilters,
  { ipHash, viewer }: SearchInput,
  now: Date,
  left: Clock,
): Promise<Outcome> {
  const sanitised = sanitizeFilters(given, now);
  const filters = { ...sanitised, freeText: stripNulls(sanitised.freeText) };

  // With no free text there is nothing to pay for, so nothing to limit.
  let embedding: number[] | undefined;
  let kind: AnswerKind = "filters";
  if (filters.freeText) {
    // The same free text comes back with every chip change, and reusing its embedding is free.
    const cached = (await readCache(embeddingKey(filters.freeText), now)) as number[] | undefined;
    if (cached) {
      embedding = cached;
    } else {
      const limit = LIMITS.chipSearchesPerHourPerIp;
      const { allowed } = await hit(`search:chip:${ipHash}`, limit, HOUR_SECONDS, now);
      if (!allowed) return fallback(filters, viewer, now, "ip_limit");
      const found = await embedAndCache(filters.freeText, now, left);
      if ("reason" in found) {
        console.warn(`Filtered search fell back: ${found.reason}`);
        return fallback(filters, viewer, now, found.reason);
      }
      embedding = found.embedding;
      kind = "model";
    }
  }

  const hits = await hybridSearch(filters, embedding ?? null, viewer, RESULT_LIMIT, now);
  return { result: { path: "smart", filters, hits }, kind };
}

/** Postgres: undefined_column. The columns this code expects aren't there yet. */
const UNDEFINED_COLUMN = "42703";

const pgCode = (error: unknown): string | undefined => {
  for (let at: unknown = error; at && typeof at === "object"; at = (at as { cause?: unknown }).cause) {
    const code = (at as { code?: unknown }).code;
    if (typeof code === "string") return code;
  }
  return undefined;
};

async function logSearch(
  { query, ipHash, skipLLM }: SearchInput,
  { result: { path, filters, hits }, kind, fallbackReason }: Outcome,
  latencyMs: number,
): Promise<void> {
  const row = {
    query: stripNulls(query),
    parsed: filters,
    path,
    latencyMs,
    resultIds: hits.map((found) => found.id),
    ipHash,
  };
  try {
    await db.insert(searchLogs).values({
      ...row,
      answerKind: kind,
      fallbackReason: fallbackReason ?? null,
      isEdit: Boolean(skipLLM),
    });
  } catch (error) {
    // Deployed before `db:migrate` added the newer columns: keep logging what the table has.
    if (pgCode(error) === UNDEFINED_COLUMN) {
      try {
        await db.insert(searchLogs).values(row);
        console.error("search_logs lacks answer_kind, fallback_reason or is_edit: run db:migrate");
        return;
      } catch (retryError) {
        error = retryError;
      }
    }
    console.error("Could not log search", error);
  }
}

/**
 * Smart search when the limits and the model allow it, keyword search when they do not.
 * Throws `LimitError` past the per-IP limit on all searches.
 */
export async function searchEvents(input: SearchInput): Promise<SearchResult> {
  const started = performance.now();
  const now = input.now ?? new Date();
  const deadline = started + (input.deadlineMs ?? LIMITS.searchDeadlineMs);
  const left: Clock = () =>
    Math.min(LIMITS.llmTimeoutMs, Math.max(0, Math.round(deadline - performance.now())));

  // Cached and keyword searches cost no model call, but each still runs SQL and logs a row.
  const limit = LIMITS.allSearchesPerHourPerIp;
  const { allowed } = await hit(`search:all:${input.ipHash}`, limit, HOUR_SECONDS, now);
  if (!allowed) throw new LimitError("too many searches from this address");

  const outcome = input.skipLLM
    ? await filteredSearch(input.skipLLM.filters, input, now, left)
    : await smartSearch(normalise(input.query), input, now, left);
  await logSearch(input, outcome, Math.round(performance.now() - started));
  return outcome.result;
}
