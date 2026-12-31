// Measures search against evals/search.jsonl. Run: npm run eval -- [--provider gemini|fake]
// Loads the seed into ariya_test relative to each line's pinned `now`, runs every query through
// searchEvents, prints a summary and writes evals/results/latest.md.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { z } from "zod";

import { AREAS, CATEGORIES } from "@/lib/constants";
import type { SearchFilters } from "@/server/search/filters";

const LINES_FILE = new URL("../evals/search.jsonl", import.meta.url);
const RESULTS_DIR = new URL("../evals/results/", import.meta.url);
/** Always the test database: the eval truncates every table first. */
const EVAL_DATABASE_URL = "postgres://ariya:ariya@localhost:5432/ariya_test";
/** A query makes up to three model calls: parse, embed and reasons. */
const MODEL_CALLS_PER_LINE = 3;
/** Under the free tier's per-minute request limit, with room to spare. */
const MAX_MODEL_CALLS_PER_MINUTE = 9;

/** How long each line must take, start to finish, so a run stays under `maxPerMinute` calls. */
export function lineSpacingMs(callsPerLine: number, maxPerMinute: number): number {
  return Math.ceil((60_000 * callsPerLine) / maxPerMinute);
}

/**
 * Why a run must fail, or null. With a real model a fallback means the run measured keyword
 * search, not the model, so its numbers would mislead.
 */
export function runFailure(provider: string, fallbacks: number, total: number): string | null {
  if (provider === "fake" || fallbacks === 0) return null;
  return `${fallbacks} of ${total} queries fell back to keyword search under ${provider}, so this run does not measure the model. Check the API key, the provider's rate limits and LLM_DAILY_CAP, then run it again.`;
}
const TOP_K = 5;

const instant = z.iso.datetime();

export const EvalLine = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    query: z.string().min(1),
    /** The moment the query is asked; the seed's dates are resolved from it. */
    now: instant,
    /** Only the fields named are scored. An empty list expects nothing to be read. */
    expect: z
      .object({
        areas: z.array(z.enum(AREAS)).optional(),
        categories: z.array(z.enum(CATEGORIES)).optional(),
        maxPriceKobo: z.int().min(0).optional(),
        freeOnly: z.boolean().optional(),
        /** As search filters it: from <= startsAt < to. */
        when: z
          .object({ from: instant, to: instant })
          .refine(({ from, to }) => new Date(from) < new Date(to), "from must be before to")
          .optional(),
      })
      .strict(),
    relevantSlugs: z.array(z.string().min(1)).min(1),
  })
  .strict();

export type EvalLine = z.infer<typeof EvalLine>;

const FIELDS = ["areas", "categories", "maxPriceKobo", "freeOnly", "when"] as const;
type Field = (typeof FIELDS)[number];

export function readEvalLines(): EvalLine[] {
  return readFileSync(LINES_FILE, "utf8")
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => EvalLine.parse(JSON.parse(line)));
}

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((item) => b.includes(item));

/** For each field the line expects, whether the search read it exactly. */
export function scoreParse(
  expected: EvalLine["expect"],
  filters: SearchFilters,
): Partial<Record<Field, boolean>> {
  const { areas, categories, maxPriceKobo, freeOnly, when } = expected;
  return {
    ...(areas && { areas: sameSet(areas, filters.areas) }),
    ...(categories && { categories: sameSet(categories, filters.categories) }),
    ...(maxPriceKobo !== undefined && { maxPriceKobo: filters.maxPriceKobo === maxPriceKobo }),
    ...(freeOnly !== undefined && { freeOnly: filters.freeOnly === freeOnly }),
    ...(when && {
      when:
        filters.dateFrom?.toISOString() === when.from && filters.dateTo?.toISOString() === when.to,
    }),
  };
}

/** Relevant events in the top five, out of as many as could fit there. */
export function recallAt5(relevant: string[], slugs: string[]): number {
  const top = slugs.slice(0, TOP_K);
  const found = relevant.filter((slug) => top.includes(slug)).length;
  return found / Math.min(TOP_K, relevant.length);
}

/** 1 / the place of the first relevant event, or 0 if none came back. */
export function reciprocalRank(relevant: string[], slugs: string[]): number {
  const index = slugs.findIndex((slug) => relevant.includes(slug));
  return index < 0 ? 0 : 1 / (index + 1);
}

type Outcome = {
  line: EvalLine;
  path: "smart" | "fallback";
  parse: Partial<Record<Field, boolean>>;
  recall: number;
  rr: number;
};

const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / (values.length || 1);
const percent = (part: number, whole: number) =>
  whole ? `${part}/${whole} (${Math.round((part / whole) * 100)}%)` : "not tested";

function report(provider: string, outcomes: Outcome[], ranAt: Date): string {
  const accuracy = FIELDS.map((field) => {
    const scored = outcomes.map((o) => o.parse[field]).filter((ok) => ok !== undefined);
    return `| Parse accuracy, ${field} | ${percent(scored.filter(Boolean).length, scored.length)} |`;
  });
  const fallbacks = outcomes.filter((o) => o.path === "fallback").length;
  const rows = outcomes.map(({ line, path, parse, recall, rr }) => {
    const wrong = FIELDS.filter((field) => parse[field] === false).join(", ") || "none";
    return `| ${line.id} | ${path} | ${wrong} | ${recall.toFixed(2)} | ${rr.toFixed(2)} |`;
  });

  return [
    "# Search eval",
    "",
    `- Provider: ${provider}`,
    `- Run at: ${ranAt.toISOString()}`,
    `- Lines: ${outcomes.length}, from evals/search.jsonl, with the seed loaded into ariya_test from each line's pinned now`,
    ...(provider === "fake"
      ? ["- The fake provider reads no filters, so these figures test the harness, not a model."]
      : []),
    "",
    "| Measure | Result |",
    "|---|---|",
    ...accuracy,
    `| Recall@${TOP_K} | ${mean(outcomes.map((o) => o.recall)).toFixed(2)} |`,
    `| MRR | ${mean(outcomes.map((o) => o.rr)).toFixed(2)} |`,
    `| Fallbacks | ${fallbacks} of ${outcomes.length} |`,
    "",
    "Parse accuracy counts only the lines whose expectations name the field; an empty list expects",
    "nothing to be read. Recall@5 is the share of a line's relevant events in its top five results,",
    "out of at most five. MRR is the mean of 1 / the rank of the first relevant result in the top",
    "ten, 0 when none came back.",
    "",
    "## Lines",
    "",
    "| Line | Path | Fields read wrong | Recall@5 | RR |",
    "|---|---|---|---|---|",
    ...rows,
    "",
  ].join("\n");
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { provider: { type: "string", default: "fake" } } });
  const provider = z.enum(["gemini", "fake"]).parse(values.provider);
  // Before the app modules load: the pool and env read these once.
  process.env.DATABASE_URL = EVAL_DATABASE_URL;
  process.env.LLM_PROVIDER = provider;

  const { getTableName, sql } = await import("drizzle-orm");
  const { db } = await import("@/server/db/client");
  const schema = await import("@/server/db/schema");
  const { searchEvents } = await import("@/server/search/search");
  const { loadSeed } = await import("./seed");
  if (provider === "fake") {
    const { fakeLLM } = await import("@/server/llm/fake");
    // Reasons are not scored. Answering them keeps the fake's `{}` from logging an error per query.
    fakeLLM.respondWith(({ prompt }) => (prompt.includes('"eventId"') ? { reasons: [] } : {}));
  }

  const lines = readEvalLines();
  const tables = [
    schema.organizers,
    schema.sandboxes,
    schema.events,
    schema.ticketTiers,
    schema.orders,
    schema.tickets,
    schema.searchLogs,
    schema.rateCounters,
    schema.searchCache,
  ].map((table) => sql.identifier(getTableName(table)));

  try {
    await db.execute(sql`TRUNCATE ${sql.join(tables, sql`, `)} CASCADE`);
    const outcomes: Outcome[] = [];
    let seededFor: string | undefined;
    for (const line of lines) {
      if (line.now !== seededFor) {
        await loadSeed(new Date(line.now));
        seededFor = line.now;
      }
      const lineStarted = Date.now();
      const result = await searchEvents({
        query: line.query,
        // One per line, so the per-visitor limit never turns the run into keyword search.
        ipHash: `eval-${line.id}`,
        viewer: { sandboxId: null },
        now: new Date(line.now),
      });
      const slugs = result.hits.map((found) => found.slug);
      outcomes.push({
        line,
        path: result.path,
        parse: scoreParse(line.expect, result.filters),
        recall: recallAt5(line.relevantSlugs, slugs),
        rr: reciprocalRank(line.relevantSlugs, slugs),
      });
      if (provider === "gemini") {
        const spacing = lineSpacingMs(MODEL_CALLS_PER_LINE, MAX_MODEL_CALLS_PER_MINUTE);
        const wait = spacing - (Date.now() - lineStarted);
        if (wait > 0) await new Promise((done) => setTimeout(done, wait));
      }
    }

    const markdown = report(provider, outcomes, new Date());
    mkdirSync(RESULTS_DIR, { recursive: true });
    writeFileSync(new URL("latest.md", RESULTS_DIR), markdown);
    console.log(markdown.split("\n## Lines")[0]);
    console.log("Wrote evals/results/latest.md");
    const fallbacks = outcomes.filter((outcome) => outcome.path === "fallback").length;
    const failure = runFailure(provider, fallbacks, outcomes.length);
    if (failure) {
      console.error(failure);
      process.exitCode = 1;
    }
  } finally {
    await db.$client.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
