# Ariya architecture

This is the longer companion to the README. It describes the system as built: the parts, how a request moves through them, the locks that keep inventory correct, the data model, and the jobs that keep the demo alive. Paths are relative to the repository root.

## Shape of the system

Ariya is one Next.js 16 App Router application written in strict TypeScript. Pages are React Server Components that read Postgres directly through server-side read models; the interactive parts (search results, checkout, the event form, the scanner, the rotating QR) are client components that call Ariya's own route handlers. Nothing in the browser holds a secret or calls a third party.

```mermaid
flowchart TB
  subgraph Client["Browser"]
    Home["/ and /browse<br/>SearchBox, SearchResults, FilterChips"]
    EventPage["/events/[slug]<br/>Checkout"]
    OrderPage["/orders/[reference]"]
    TicketPage["/tickets/[viewKey]<br/>RotatingQr"]
    Org["/organizer, /organizer/events/new,<br/>/organizer/events/[id]"]
    Scan["/organizer/events/[id]/scan<br/>Scanner"]
    Insights["/insights"]
  end

  subgraph Routes["Route handlers (src/app/api)"]
    RSearch["POST /api/search"]
    RCheckout["POST /api/checkout"]
    RCallback["GET /checkout/callback"]
    RWebhook["POST /api/paystack/webhook"]
    RQr["GET /api/tickets/[viewKey]/qr"]
    RDemo["POST /api/demo"]
    REvents["POST /api/organizer/events"]
    RScan["POST /api/scan"]
    RCron["GET /api/cron/daily"]
  end

  subgraph Server["Domain modules (src/server)"]
    Search["search/: parse, filters,<br/>retrieve, reasons, search"]
    Inventory["inventory.ts, availability.ts"]
    Confirm["payments/confirm.ts"]
    Tickets["tickets.ts"]
    Sandbox["sandbox.ts, organizer.ts, events.ts"]
    Rate["ratelimit.ts"]
    Email["email.ts"]
    Maint["maintenance.ts"]
    Views["catalog.ts, orders-view.ts, insights.ts"]
  end

  subgraph Providers["Provider interfaces, real or fake by env"]
    LLM["LLMProvider<br/>gemini.ts | fake.ts"]
    Pay["PaymentProvider<br/>Paystack | fake"]
    Mail["EmailProvider<br/>Resend | fake"]
  end

  PG[("Postgres 17 + pgvector<br/>Neon in production")]

  Home --> RSearch --> Search
  EventPage --> RCheckout --> Inventory
  RCheckout --> Pay
  RCallback --> Confirm
  RWebhook --> Confirm
  Confirm --> Pay
  Confirm --> Tickets
  Confirm --> Email --> Mail
  TicketPage --> RQr --> Tickets
  Org --> RDemo --> Sandbox
  Org --> REvents --> Sandbox
  Scan --> RScan --> Tickets
  RCron --> Maint
  Search --> LLM
  Search --> Rate
  Sandbox --> LLM
  Inventory --> PG
  Confirm --> PG
  Tickets --> PG
  Search --> PG
  Sandbox --> PG
  Rate --> PG
  Maint --> PG
  Views --> PG
  Insights --> Views
```

### Configuration and providers

`src/lib/env.ts` parses the environment with Zod on first use, so importing it never throws during `next build`. It requires every secret, requires the matching API key when a real provider is chosen, and rejects any `fake` provider when `VERCEL_ENV=production`. Providers are chosen by `LLM_PROVIDER`, `PAYMENT_PROVIDER` and `EMAIL_PROVIDER`.

- `src/server/llm/core.ts` defines `LLMProvider` (`generateJson`, `embed`), `LLMError` with a `kind` (`timeout`, `rate_limited`, `invalid_output` or `unavailable`), `withTimeout` and `validate`. `gemini.ts` uses `gemini-3.5-flash-lite` for structured output, at the minimal thinking level, and `gemini-embedding-001` at 768 dimensions. `fake.ts` returns `{}` for every JSON request and builds deterministic embeddings by hashing words into signed positions, so shared words give a higher cosine. Tests can make it answer, or fail with a chosen kind.
- `src/server/payments/provider.ts` defines `PaymentProvider` (`initialize`, `verify`, `refund`, `verifyWebhook`). The Paystack implementation uses the REST API and an HMAC-SHA512 webhook signature. The fake sends the buyer straight to the callback URL and reports every known order as paid in full unless a test says otherwise.
- `src/server/email.ts` defines `EmailProvider`. Resend is called with an 8 second timeout; the fake records what it would have sent.

## Search

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant R as POST /api/search
  participant S as searchEvents
  participant L as LLMProvider
  participant P as Postgres

  B->>R: query, plus filters when a chip was removed
  R->>S: query, ipHash, viewer from the session cookie
  S->>P: search_cache lookup (query + Lagos date + sandbox)
  alt cached
    P-->>S: result
  else not cached
    S->>P: rate_counters: per-IP hourly, then global daily
    alt over a limit
      S->>P: rule-based parse, full-text only
    else within limits
      S->>L: generateJson(parse prompt, JSON schema), 4 s
      L-->>S: filters, Zod-validated, then sanitised
      S->>L: embed(freeText), 4 s
      S->>P: hybridSearch: hard filters, vector + full-text, RRF
      S->>L: generateJson(reasons for top 5), 4 s
      Note over S: reasons for unknown ids dropped, 90 chars max
      S->>P: write search_cache (result, embedding)
    end
  end
  S->>P: insert search_logs (query, parsed, path, latency, result ids, ipHash)
  S-->>B: { path, filters, hits, notice? }
```

A failure at the parse or the query embedding (`LLMError` of any kind) sends the request to the fallback path: `parseQueryFallback` reads areas, categories, weekdays, "today", "tonight", "this weekend", "under ₦5k" and "free" with regular expressions, and `keywordSearch` runs the same SQL with no vector ranking. If every word has to match and none does, the fallback retries with the filters alone. A failure in the reasons call only costs the reasons.

**The retrieval query** (`src/server/search/retrieve.ts`) is a single statement:

1. A `candidates` CTE selects every event the viewer may see (`visibleEventsWhere`: published, starting after now, public or in the viewer's own sandbox) that passes every hard filter, joined laterally to its cheapest tier that still has unclaimed tickets. An event with none is sold out and drops out here, so search can never offer it.
2. Up to two rankings over the candidates, each limited to 50: `embedding <=> query_vector` (cosine distance) when there is an embedding, and `ts_rank_cd(search, websearch_to_tsquery('english', freeText))` when there is free text. `events.search` is a generated, weighted `tsvector` over title (A), tags (B), description (C), and venue and area (D).
3. Reciprocal rank fusion: each event scores `sum(1 / (60 + rank))` over the rankings it appears in. Ties fall back to start time, then id, so results are deterministic.

With neither free text nor an embedding, the candidates come back soonest first.

**Filter hygiene.** `sanitizeFilters` (`filters.ts`) is the only way filters enter retrieval, whether they come from the model or from a visitor editing chips. Unknown areas and categories are dropped, reversed date ranges are swapped, ranges entirely in the past are dropped, ranges are clamped to the catalogue's horizon, and a price must be a non-negative number within `int4`. Relative dates are resolved in code (`src/lib/time.ts`) against the wall clock in Africa/Lagos, which is UTC+1 all year; a range never starts before now, and date ranges are always `from <= starts_at < to`.

**Caching.** Results are cached for 10 minutes under a hash of the normalised query, the Lagos date and the viewer's sandbox id, so one visitor's private events never appear in another visitor's cached results. Query embeddings are cached by text alone, so removing a chip reuses the embedding instead of paying for another.

**Limits.** `src/server/ratelimit.ts` keeps fixed-window counters in `rate_counters` and increments with one `INSERT ... ON CONFLICT DO UPDATE ... RETURNING`, so concurrent callers can't both take the last place. Keys are `search:all:<hash>` (120 searches of any kind per hour, then 429), `search:ip:<hash>` (20 smart searches per hour), `search:chip:<hash>` (60 per hour, only for chip edits that need a new embedding), `llm:daily` (`LLM_DAILY_CAP` model calls per day, spent by every parse, embedding and reasons call a visitor can cause, publish included, through `src/server/llm/budget.ts`), `demo:ip:<hash>` and `demo:daily` (sandboxes: 3 per address per hour, 100 per day). Free and paid ticket limits per address (10 and 20 per 24 hours) are counted from `orders` inside the hold transaction, under the per-address lock.

## Checkout, payment and tickets

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant C as POST /api/checkout
  participant I as placeHold
  participant P as Postgres
  participant PS as Paystack
  participant K as confirmOrder

  B->>C: tierId, quantity, name, email
  C->>P: tier visible to this viewer?
  C->>I: placeHold
  I->>P: BEGIN, advisory lock on hold-ip:hash
  I->>P: SELECT tier FOR UPDATE, count active holds and sold
  I->>P: INSERT order (pending, expires in 10 min), COMMIT
  alt free order
    C->>K: confirmOrder(skipVerify)
    C-->>B: /orders/reference
  else paid
    C->>PS: initialize(reference, amount, callback URL)
    C-->>B: Paystack checkout URL
    B->>PS: pays with the test card
    par browser returns
      PS-->>B: redirect to /checkout/callback
      B->>K: confirmOrder(reference)
    and webhook
      PS->>K: charge.success, signature checked
    end
    K->>PS: verify(reference), outside any transaction
    K->>P: BEGIN, order FOR UPDATE, tier FOR UPDATE
    K->>P: paid: sold += qty, issue tickets, or paid_unfulfilled / failed
    K->>P: COMMIT
    K->>PS: refund, once, after commit (if due)
    K->>K: ticket email, once, after commit (first transition only)
    B->>B: /orders/reference, then /tickets/viewKey
  end
```

### Inventory and lock order

`available = capacity - sold - active holds`, where an active hold is `status = 'pending' AND expires_at > now`. The SQL fragments for "active hold" and "unclaimed tickets" live in `src/server/availability.ts` and are shared by checkout and search, so the two can't disagree about what is on sale.

The lock rules, which every path follows:

| Path | Locks, in order |
| --- | --- |
| `placeHold` | `pg_advisory_xact_lock(hashtext('hold-ip:' \|\| ipHash))`, then the tier row `FOR UPDATE` |
| `confirmOrder` | the order row `FOR UPDATE`, then the tier row `FOR UPDATE`; never the IP lock |
| Daily jobs (seed reset, hold expiry) | order rows, then tier rows `FOR UPDATE`, as in `confirmOrder` |

Anything that changes `sold` or an order's status holds the tier lock, and nothing takes the IP lock after a tier lock, so there is no cycle to deadlock on. The advisory lock makes the "at most 5 active holds per hashed IP" check exact even when one address holds several tiers at once.

### Confirmation is idempotent

`confirmOrder` can be called by the webhook, the browser callback, and the free-order path, in any order and at the same time. The provider's `verify` is called before the transaction, so a slow Paystack never holds a row lock. Inside the transaction, with the order row locked:

- an order already `paid` returns its existing ticket view keys;
- an order already `paid_unfulfilled` or settled as failed returns that;
- a verified amount that differs from `orders.amount_kobo` (fixed at hold time) settles the order as `failed` with `paid_at` set, and marks a refund due;
- otherwise, if the hold has lapsed and not enough tickets are free now, the order becomes `paid_unfulfilled` and a refund is due;
- otherwise `sold` goes up, the order becomes `paid` and tickets are issued.

Refund and email happen after commit, and only from the call that made the transition, so neither can hold locks or undo a purchase. Revenue counts `paid` orders only.

### QR tokens and check-in

Each ticket has a random id and a separate random `view_key` for its page link. `qrToken(ticketId)` is `ticketId.window.HMAC-SHA256(QR_SECRET, ticketId.window)` where `window` is the 30-second slot number. The ticket page renders the current token server-side and `RotatingQr` fetches a fresh one from `/api/tickets/[viewKey]/qr` (`Cache-Control: no-store`) when the window turns.

`checkIn` verifies the signature in constant time, accepts the current and the previous window, checks the ticket belongs to the event being scanned and that the event belongs to the scanning organizer, and then runs `UPDATE tickets SET checked_in_at = now WHERE id = $1 AND event_id = $2 AND checked_in_at IS NULL`. Zero rows updated means "Already used" (with the time) or "Wrong event". The printed `ARY-XXXX-XXXX` code under the QR is for help with an order and is never accepted at the door, because accepting it would bypass the rotating signature.

## Demo sandboxes

There is no public organizer sign-up. `POST /api/demo` creates a sandbox row, a demo organizer and private copies of two seed events with made-up sales (nobody checked in yet: the copies are still to come), then sets an `httpOnly` cookie holding `{sandboxId, organizerId, expiresAt}` signed with HMAC-SHA256 (`SESSION_SECRET`). An address can start 3 sandboxes an hour, the whole site 100 a day, and a sandbox can publish 10 events a day.

Isolation is enforced in the queries, not the UI: browse and search filter with `visibleEventsWhere(viewer)`, checkout refuses a tier whose event the viewer can't see, the scanner and the organizer pages check ownership, and the search cache key includes the sandbox id. Deleting a sandbox cascades to its organizer, events, tiers, orders and tickets. Sandbox events never send email, because their titles are visitors' own text.

## Data model

```mermaid
erDiagram
  sandboxes ||--o{ organizers : "owns (demo)"
  sandboxes ||--o{ events : "owns (demo)"
  organizers ||--o{ events : runs
  events ||--o{ ticket_tiers : sells
  ticket_tiers ||--o{ orders : "held or bought"
  events ||--o{ orders : for
  orders ||--o{ tickets : issues
  ticket_tiers ||--o{ tickets : of

  sandboxes {
    uuid id
    text ip_hash
    timestamptz expires_at
  }
  organizers {
    uuid id
    text name
    bool is_demo
    uuid sandbox_id
  }
  events {
    uuid id
    text slug
    text title
    text category
    text area
    timestamptz starts_at
    event_status status
    bool is_seed
    vector embedding
    tsvector search
    uuid sandbox_id
  }
  ticket_tiers {
    uuid id
    int price_kobo
    int capacity
    int sold
    int baseline_sold
  }
  orders {
    uuid id
    int quantity
    int amount_kobo
    order_status status
    timestamptz expires_at
    text payment_reference
    email_status email_status
    text ip_hash
  }
  tickets {
    uuid id
    text view_key
    timestamptz checked_in_at
  }
```

Alongside these: `search_logs` (query, parsed filters as jsonb, path, latency, result ids, ip hash), `rate_counters` (key, window start, count) and `search_cache` (key, jsonb value, expiry). Money is integer kobo throughout and displayed as naira. Order statuses are `pending`, `paid`, `expired`, `failed` and `paid_unfulfilled`.

Indexes: HNSW on `events.embedding` (`vector_cosine_ops`), GIN on `events.search`, and `(status, starts_at)` on events, plus hold-lookup indexes on orders. At seed scale (150 public events plus sandboxes) the hybrid query's CTE means the planner scans candidates rather than using the HNSW or GIN index. That is fast at this size; a larger catalogue would need the rankings rewritten as index-ordered subqueries.

Migrations are Drizzle Kit SQL files in `drizzle/`. `0000_init.sql` creates the `vector` extension and an `IMMUTABLE` wrapper around `array_to_string`, which the generated `tsvector` column needs.

## Keeping the demo alive

The catalogue is 150 fictional events in `seed/events.json`, loaded by `scripts/seed.ts`, which is safe to rerun: events are matched by slug and re-embedded with the current provider. Vercel's cron calls `GET /api/cron/daily` at 04:00 UTC with `Authorization: Bearer $CRON_SECRET`. `runDaily` (`src/server/maintenance.ts`), every step safe to repeat:

1. rolls seed events that have started forward by whole weeks, so each keeps its weekday;
2. deletes visitors' orders (and, by cascade, tickets) for seed events once they are a day old, and sets each seed tier's `sold` back to its `baseline_sold` plus what paid orders still hold, so "nearly sold out" never becomes permanently sold out;
3. deletes sandboxes past their 24 hours, which cascades to everything in them;
4. marks lapsed holds `expired` (for tidiness: they already stopped counting);
5. deletes search logs older than 30 days, expired cache rows and old rate counters.

The daily call also wakes Neon once a day, though nothing depends on it.

## Testing

- **Vitest** (`tests/`) runs against a real Postgres database, `ariya_test`, one file at a time because the files share it, with every provider faked. `vitest.config.ts` pins the database URL so a test can never truncate a real database.
- **Playwright** (`e2e/loop.spec.ts`, `playwright.config.ts`) runs the whole loop in Chromium against a production build on port 3200. `e2e/global-setup.ts` creates `ariya_e2e` if needed, migrates it, truncates every table (which also clears the demo's per-address limit) and seeds it. The web server is configured on the Playwright project rather than at the top level, so it starts only after the database is ready.
- **Evals** (`scripts/eval.ts`, `evals/search.jsonl`) run 40 queries through `searchEvents` with the seed loaded relative to each line's pinned time, and report parse accuracy per field, recall@5 and MRR. The harness's scoring functions have unit tests; the real Gemini run is the weekly `Search eval` workflow, on demand or on Mondays.
- **CI** (`.github/workflows/ci.yml`) has two jobs, each with its own `pgvector/pgvector:pg17` service: `test` (lint, typecheck, migrate, Vitest, build) and `e2e` (Chromium, then `npm run e2e`).
