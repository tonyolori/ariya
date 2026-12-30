import { and, eq, gt, gte, inArray, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/server/db/client";
import { events, orders, ticketTiers } from "@/server/db/schema";
import type { SearchFilters } from "@/server/search/filters";

export type Viewer = { sandboxId: string | null };

export type EventHit = {
  id: string;
  slug: string;
  title: string;
  venue: string;
  area: string;
  startsAt: Date;
  /** The cheapest tier that still has tickets. */
  minPriceKobo: number;
  category: string;
  soldOut: boolean;
  ownedBySandbox: boolean;
};

/** How many events each ranking contributes to the fusion. */
const RANKED_PER_METHOD = 50;
/** The usual reciprocal rank fusion constant: it damps the lead of the very top ranks. */
const RRF_K = 60;

/** The id comes from a visitor's cookie, and Postgres errors on a malformed uuid. */
function viewerSandbox({ sandboxId }: Viewer): string | null {
  return z.guid().safeParse(sandboxId).success ? sandboxId : null;
}

/** What a viewer may see in browse and search: upcoming public events and their own sandbox's. */
export function visibleEventsWhere(viewer: Viewer, now = new Date()): SQL {
  const sandboxId = viewerSandbox(viewer);
  return and(
    eq(events.status, "published"),
    gt(events.startsAt, now),
    or(isNull(events.sandboxId), sandboxId ? eq(events.sandboxId, sandboxId) : sql`false`),
  )!;
}

/**
 * The cheapest tier of the outer event with tickets left, or null if it is sold out.
 * A held ticket is one in a pending order that has not expired, as in `inventory.ts`.
 */
function cheapestAvailablePrice(now: Date): SQL {
  const held = sql`SELECT coalesce(sum(${orders.quantity}), 0) FROM ${orders} WHERE ${and(
    eq(orders.tierId, ticketTiers.id),
    eq(orders.status, "pending"),
    gt(orders.expiresAt, now),
  )}`;
  return sql`SELECT min(${ticketTiers.priceKobo}) AS min_price_kobo FROM ${ticketTiers}
    WHERE ${ticketTiers.eventId} = ${events.id}
      AND ${ticketTiers.capacity} - ${ticketTiers.sold} - (${held}) > 0`;
}

/** Every event that passes the hard filters. Ranking only reorders and narrows these. */
function candidates(filters: SearchFilters, viewer: Viewer, now: Date): SQL {
  const { dateFrom, dateTo, areas, categories, maxPriceKobo, freeOnly } = filters;
  const where = and(
    visibleEventsWhere(viewer, now),
    dateFrom && gte(events.startsAt, dateFrom),
    dateTo && lt(events.startsAt, dateTo),
    areas.length ? inArray(events.area, areas) : undefined,
    categories.length ? inArray(events.category, categories) : undefined,
    sql`tier.min_price_kobo IS NOT NULL`,
    maxPriceKobo === undefined ? undefined : sql`tier.min_price_kobo <= ${maxPriceKobo}`,
    // Prices are never negative, so a cheapest price of 0 means a free tier has tickets.
    freeOnly ? sql`tier.min_price_kobo = 0` : undefined,
  );
  return sql`SELECT ${events.id}, ${events.slug}, ${events.title}, ${events.venue}, ${events.area},
      ${events.category}, ${events.startsAt}, ${events.sandboxId}, ${events.embedding},
      ${events.search}, tier.min_price_kobo
    FROM ${events} CROSS JOIN LATERAL (${cheapestAvailablePrice(now)}) AS tier
    WHERE ${where}`;
}

/** One SELECT of (id, rank) from the candidates for each ranking that has something to go on. */
function rankings(freeText: string, queryEmbedding: number[] | null): SQL[] {
  const ranked: SQL[] = [];
  if (queryEmbedding) {
    const vector = `[${queryEmbedding.join(",")}]`;
    ranked.push(sql`SELECT id,
        row_number() OVER (ORDER BY embedding <=> ${vector}::vector, starts_at, id) AS rank
      FROM candidates WHERE embedding IS NOT NULL
      ORDER BY rank LIMIT ${RANKED_PER_METHOD}`);
  }
  if (freeText) {
    ranked.push(sql`SELECT id,
        row_number() OVER (ORDER BY ts_rank_cd(search, query) DESC, starts_at, id) AS rank
      FROM candidates, websearch_to_tsquery('english', ${freeText}) AS query
      WHERE search @@ query
      ORDER BY rank LIMIT ${RANKED_PER_METHOD}`);
  }
  return ranked;
}

type Row = {
  id: string;
  slug: string;
  title: string;
  venue: string;
  area: string;
  category: string;
  // Raw queries skip drizzle's column mapping, so timestamps arrive as text.
  starts_at: string;
  min_price_kobo: number;
  owned: boolean;
};

/**
 * Filtered events, best first by reciprocal rank fusion of vector and full-text rank.
 * With neither a query embedding nor free text, soonest first.
 */
export async function hybridSearch(
  filters: SearchFilters,
  queryEmbedding: number[] | null,
  viewer: Viewer,
  limit = 10,
  now = new Date(),
): Promise<EventHit[]> {
  const ranked = rankings(filters.freeText.trim(), queryEmbedding);
  const union = sql.join(
    ranked.map((ranking) => sql`(${ranking})`),
    sql` UNION ALL `,
  );
  const fused = sql`SELECT id, sum(1.0 / (${RRF_K}::int + rank)) AS score
    FROM (${union}) AS ranked GROUP BY id`;

  const { rows } = await db.execute<Row>(sql`
    WITH candidates AS (${candidates(filters, viewer, now)})
    SELECT id, slug, title, venue, area, category, starts_at, min_price_kobo,
      coalesce(sandbox_id = ${viewerSandbox(viewer)}::uuid, false) AS owned
    FROM candidates
    ${ranked.length ? sql`JOIN (${fused}) AS fused USING (id)` : sql``}
    ORDER BY ${ranked.length ? sql`fused.score DESC,` : sql``} starts_at, id
    LIMIT ${limit}
  `);

  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    title: row.title,
    venue: row.venue,
    area: row.area,
    startsAt: new Date(row.starts_at),
    minPriceKobo: row.min_price_kobo,
    category: row.category,
    // Sold-out events are filtered out above.
    soldOut: false,
    ownedBySandbox: row.owned,
  }));
}

/** `hybridSearch` without the vector part, for when no embedding can be had. */
export function keywordSearch(
  filters: SearchFilters,
  viewer: Viewer,
  limit = 10,
  now = new Date(),
): Promise<EventHit[]> {
  return hybridSearch(filters, null, viewer, limit, now);
}
