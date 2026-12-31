import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  vector,
} from "drizzle-orm/pg-core";

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });
const timestamptz = (name: string) => timestamp(name, { withTimezone: true });
const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamptz("created_at").notNull().defaultNow();

export const eventStatus = pgEnum("event_status", ["draft", "published"]);
export const orderStatus = pgEnum("order_status", [
  "pending",
  "paid",
  "expired",
  "failed",
  "paid_unfulfilled",
]);
export const emailStatus = pgEnum("email_status", [
  "sent",
  "skipped_limit",
  "failed",
  "skipped_demo",
]);
export const searchPath = pgEnum("search_path", ["smart", "fallback"]);
/** What became of a refund request: `failed` means it was never accepted and needs a person. */
export const refundStatus = pgEnum("refund_status", ["requested", "failed"]);

export const sandboxes = pgTable("sandboxes", {
  id: id(),
  ipHash: text("ip_hash").notNull(),
  createdAt: createdAt(),
  expiresAt: timestamptz("expires_at").notNull(),
});

export const organizers = pgTable("organizers", {
  id: id(),
  name: text("name").notNull(),
  email: text("email"),
  isDemo: boolean("is_demo").notNull().default(false),
  // Cascade, never "set null": a null sandbox_id means public.
  sandboxId: uuid("sandbox_id").references(() => sandboxes.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
});

export const events = pgTable(
  "events",
  {
    id: id(),
    organizerId: uuid("organizer_id")
      .notNull()
      .references(() => organizers.id, { onDelete: "cascade" }),
    sandboxId: uuid("sandbox_id").references(() => sandboxes.id, { onDelete: "cascade" }),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    category: text("category").notNull(),
    tags: text("tags").array().notNull().default([]),
    venue: text("venue").notNull(),
    area: text("area").notNull(),
    startsAt: timestamptz("starts_at").notNull(),
    endsAt: timestamptz("ends_at").notNull(),
    cover: text("cover"),
    status: eventStatus("status").notNull().default("draft"),
    isSeed: boolean("is_seed").notNull().default(false),
    embedding: vector("embedding", { dimensions: 768 }),
    // immutable_array_to_string is created by hand in the initial migration:
    // array_to_string is only STABLE, which Postgres rejects in a generated column.
    search: tsvector("search").generatedAlwaysAs(
      sql`setweight(to_tsvector('english', coalesce(title, '')), 'A') || setweight(to_tsvector('english', immutable_array_to_string(tags, ' ')), 'B') || setweight(to_tsvector('english', coalesce(description, '')), 'C') || setweight(to_tsvector('english', coalesce(venue, '') || ' ' || coalesce(area, '')), 'D')`,
    ),
    createdAt: createdAt(),
  },
  (table) => [
    index("events_embedding_idx").using("hnsw", table.embedding.op("vector_cosine_ops")),
    index("events_search_idx").using("gin", table.search),
    index("events_status_starts_at_idx").on(table.status, table.startsAt),
  ],
);

export const ticketTiers = pgTable(
  "ticket_tiers",
  {
    id: id(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    priceKobo: integer("price_kobo").notNull(),
    capacity: integer("capacity").notNull(),
    sold: integer("sold").notNull().default(0),
    baselineSold: integer("baseline_sold").notNull().default(0),
  },
  (table) => [
    check("ticket_tiers_price_kobo_not_negative", sql`${table.priceKobo} >= 0`),
    check("ticket_tiers_capacity_positive", sql`${table.capacity} > 0`),
    check("ticket_tiers_sold_not_negative", sql`${table.sold} >= 0`),
    check("ticket_tiers_baseline_sold_not_negative", sql`${table.baselineSold} >= 0`),
    check("ticket_tiers_sold_within_capacity", sql`${table.sold} <= ${table.capacity}`),
  ],
);

export const orders = pgTable(
  "orders",
  {
    id: id(),
    tierId: uuid("tier_id")
      .notNull()
      .references(() => ticketTiers.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull(),
    // Fixed when the hold is placed, so a later price change cannot reject the payment.
    amountKobo: integer("amount_kobo").notNull(),
    buyerName: text("buyer_name").notNull(),
    buyerEmail: text("buyer_email").notNull(),
    ipHash: text("ip_hash").notNull(),
    status: orderStatus("status").notNull().default("pending"),
    expiresAt: timestamptz("expires_at").notNull(),
    paymentReference: text("payment_reference").notNull().unique(),
    createdAt: createdAt(),
    paidAt: timestamptz("paid_at"),
    // What became of the ticket email; null until one has been attempted.
    emailStatus: emailStatus("email_status"),
    // When the event started at the time of the hold, so a late payment can tell that it has
    // since moved. Null on orders from before it was recorded.
    eventStartsAt: timestamptz("event_starts_at"),
    // Set once a refund has been asked for; null when none was due, or on older orders.
    refundStatus: refundStatus("refund_status"),
  },
  (table) => [
    check("orders_quantity_range", sql`${table.quantity} BETWEEN 1 AND 10`),
    index("orders_event_id_idx").on(table.eventId),
    index("orders_tier_status_expires_idx").on(table.tierId, table.status, table.expiresAt),
    index("orders_ip_status_expires_idx").on(table.ipHash, table.status, table.expiresAt),
  ],
);

export const tickets = pgTable(
  "tickets",
  {
    id: id(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    tierId: uuid("tier_id")
      .notNull()
      .references(() => ticketTiers.id, { onDelete: "cascade" }),
    viewKey: text("view_key").notNull().unique(),
    checkedInAt: timestamptz("checked_in_at"),
    createdAt: createdAt(),
  },
  // Cascading deletes and the door count look tickets up by these.
  (table) => [
    index("tickets_order_id_idx").on(table.orderId),
    index("tickets_event_id_idx").on(table.eventId),
  ],
);

export const searchLogs = pgTable(
  "search_logs",
  {
    id: id(),
    createdAt: createdAt(),
    query: text("query").notNull(),
    parsed: jsonb("parsed"),
    path: searchPath("path").notNull(),
    latencyMs: integer("latency_ms").notNull(),
    resultIds: uuid("result_ids").array().notNull().default([]),
    ipHash: text("ip_hash").notNull(),
    // Added after launch, so all nullable: rows from before read as unknown on /insights, and
    // logging falls back to the columns above if a deploy lands before the migration.
    /** model, cache, filters or keyword: what actually answered. */
    answerKind: text("answer_kind"),
    /** Why keyword search answered, when it did. */
    fallbackReason: text("fallback_reason"),
    /** A filter change on the results, not a typed search. */
    isEdit: boolean("is_edit").default(false),
  },
  // /insights reads a week at a time and the daily job purges by age.
  (table) => [index("search_logs_created_at_idx").on(table.createdAt)],
);

export const rateCounters = pgTable(
  "rate_counters",
  {
    key: text("key").notNull(),
    windowStart: timestamptz("window_start").notNull(),
    count: integer("count").notNull(),
  },
  (table) => [primaryKey({ columns: [table.key, table.windowStart] })],
);

export const searchCache = pgTable("search_cache", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  expiresAt: timestamptz("expires_at").notNull(),
});
