# Ariya

Ariya is event ticketing for Lagos where you find a night out by describing it. Type "something chill in Lekki this Friday, live music, under ₦10k" and a language model turns the sentence into filters you can see and remove, Postgres finds the events that pass them, and each result says in one line why it fits. The model never decides what exists: every result is a real, upcoming, on-sale event read from the database, and when the model is slow, rate-limited or down, search quietly switches to keyword matching and still answers.

Around the search sits a complete ticketing loop built to hold up: an organizer publishes an event, an attendee finds it, buys a ticket in Paystack test mode, gets a QR code that changes every 30 seconds, and is scanned in at the door exactly once. Concurrent buyers can't oversell a tier, a payment that arrives after its hold lapsed is handled, and the webhook and the browser callback can both confirm the same order without issuing tickets twice.

**Live demo: coming soon.**

No sign-up: "Try as demo organizer" opens a private sandbox, with two events already selling, that only your browser can see and that is deleted after 24 hours.

## Contents

- [Architecture](#architecture)
- [How search works](#how-search-works)
- [How overselling is prevented](#how-overselling-is-prevented)
- [Tickets and the door](#tickets-and-the-door)
- [Search evals](#search-evals)
- [Tests](#tests)
- [Known limits](#known-limits)
- [Run it locally](#run-it-locally)
- [Deploy](#deploy)
- [Email: DNS for ariya.tonyolori.com](#email-dns-for-ariyatonyoloricom)

## Architecture

One Next.js 16 App Router app serves the pages and the API. Everything with a secret or a cost runs on the server; the browser only ever talks to Ariya's own routes.

```mermaid
flowchart LR
  subgraph Browser
    UI["Pages: search, event, checkout,<br/>ticket, organizer, scanner, insights"]
  end

  subgraph Vercel["Next.js on Vercel"]
    API["/api/search, /api/checkout,<br/>/api/scan, /api/demo, ..."]
    Search["Search pipeline<br/>parse, retrieve, reasons"]
    Inv["Inventory and orders<br/>row locks, holds"]
    Tix["Tickets<br/>HMAC QR, check-in"]
    Cron["/api/cron/daily"]
  end

  subgraph Neon["Neon Postgres + pgvector"]
    DB[("events, tiers, orders,<br/>tickets, sandboxes,<br/>search_logs, rate_counters,<br/>search_cache")]
  end

  Gemini["Gemini<br/>gemini-3.5-flash-lite,<br/>gemini-embedding-001"]
  Paystack["Paystack<br/>test mode"]
  Resend["Resend<br/>tickets@ariya.tonyolori.com"]

  UI --> API
  API --> Search --> DB
  Search -- "filters JSON, embeddings, reasons" --> Gemini
  API --> Inv --> DB
  Inv -- "initialize, verify, refund" --> Paystack
  Paystack -- "signed webhook" --> API
  API --> Tix --> DB
  Inv -- "ticket email" --> Resend
  VercelCron(["Vercel cron, daily"]) --> Cron --> DB
```

The model, the payment provider and the email provider each sit behind a small interface (`LLMProvider`, `PaymentProvider`, `EmailProvider`) with a fake for local work and tests, selected by environment variable. `src/lib/env.ts` parses the environment on first use and rejects a fake provider when `VERCEL_ENV=production`. Parsing is lazy, so a misconfigured deploy still builds and starts; every request that reads configuration then fails with the list of problems.

[docs/architecture.md](docs/architecture.md) goes further: request flows, the lock order, the data model and the daily maintenance job.

## How search works

The code is in `src/server/search/`. One request does at most three model calls, each with a 4 second timeout.

1. **Parse.** Gemini turns the sentence into filters with structured output: a JSON schema for the model, then a Zod parse of what comes back (`parse.ts`). The fields are a date range, areas, categories, a maximum price, free-only, and `freeText`, the "vibe" words left once dates, places and prices are taken out. Relative dates ("tonight", "this Friday", "next weekend") are resolved in code against the current date in Africa/Lagos, not by the model. Output that is valid JSON but breaks the domain is cleaned rather than trusted (`filters.ts`): an area or category not on the fixed list is dropped, a reversed date range is reordered, a range entirely in the past is dropped, and a negative or out-of-range price is discarded.
2. **Retrieve.** One SQL query (`retrieve.ts`) first applies the hard filters: published, in the future, visible to this viewer, not sold out, and every parsed filter. Only events that pass all of them are ranked. Ranking is hybrid: pgvector cosine distance between the event's embedding and the embedded `freeText`, and Postgres full-text rank on the same text, merged by reciprocal rank fusion (k = 60). The top 10 come back.
3. **Grounded reasons.** A second, small call writes a one-line reason for each of the top 5 (`reasons.ts`). It sees only those five events' fields and is told to use nothing else. A reason naming an event id that was not in the list is dropped, reasons are cut to 90 characters, and if the call fails the results simply show without reasons.
4. **Show the working.** The parsed filters appear as chips along the top of the results. Removing one re-runs retrieval with the edited filters and no parse call, reusing the cached query embedding.

**Fallback.** If the model times out, returns a 429, errors, or returns something that fails validation, or if a limit has been reached, the same query runs through a small rule-based parser (areas, categories, weekdays, "this weekend", "under ₦5k", "free") and plain full-text search over the same candidates. The page says "Smart search is resting; showing keyword results." and still shows results. If every word must match and nothing does, it widens to the filters alone rather than showing an empty page.

**Cost and abuse caps.** Every model call a visitor can cause (a parse, a query embedding, the reasons, the embedding for a chip edit, the embedding when a demo event is published) counts against one site-wide daily allowance, `LLM_DAILY_CAP`. A smart search costs up to three calls. When the allowance is spent, searches use the keyword path, chip edits re-rank by keywords and say so (they are never labelled smart), reasons are left out and published events wait without an embedding.

| Guard | Value |
| --- | --- |
| Model calls, whole site | `LLM_DAILY_CAP` per day (default 200, counted in UTC days) |
| Smart searches per hashed address | 20 per hour |
| Chip edits that need a new embedding, per hashed address | 60 per hour |
| All searches per hashed address, cached and keyword ones included | 120 per hour, then HTTP 429 |
| One search, start to finish | about 6 s; each model call gets at most 4 s of what is left, and reasons are skipped once the time is spent |
| Identical normalised query | cached 10 minutes, per Lagos date and per sandbox |
| Events a demo sandbox can publish | 10 per day (each publish costs one model call) |
| Demo sandboxes | 3 per hashed address per hour, 100 per day for the whole site |
| Free tickets per hashed address | 10 per 24 hours |
| Paid tickets per hashed address | 20 per 24 hours |

The default of 200 model calls is deliberately low. Set `LLM_DAILY_CAP` from the current Gemini free-tier numbers for your project in AI Studio (requests per day for the generation model and the embedding model), which Google can change without notice. Per-address limits are checked before the site-wide allowance, so one noisy visitor can't use up everyone's day. IPs are never stored: only an HMAC-SHA256 of the address with a server secret, truncated to 32 hex characters. An IPv6 address counts by its /64, since one device can pick any address inside that. Counters live in Postgres (`rate_counters`), so there is no Redis.

**Logging and /insights.** Every search logs the query, the parsed filters, which path ran, the latency and the result ids. `/insights` shows aggregates only (search volume, fallback rate, p50 and p95 latency, the most common areas and categories) and never anyone's query text. Raw query text is kept for 30 days for eval work.

## How overselling is prevented

Tickets are general admission per tier. A tier's availability is `capacity - sold - active holds`, where a hold is an order with `status = 'pending' AND expires_at > now()`. Holds last 10 minutes and need no cleanup job to expire: past `expires_at` they stop counting.

Placing a hold (`src/server/inventory.ts`) is one transaction that takes a per-IP advisory lock (at most 5 active holds per hashed IP), then locks the tier row with `SELECT ... FOR UPDATE`, recomputes availability and inserts the hold only if enough are left. Concurrent buyers of one tier queue on that row lock, so the check and the insert can't interleave. Lock order is fixed so the paths that touch inventory can't deadlock each other: a hold takes the IP lock before the tier row, confirmation takes the order row before the tier row, and nothing takes the IP lock after a tier lock. The `pg` driver is used everywhere, locally and on Neon's pooled endpoint, because it supports interactive transactions; Neon's HTTP driver does not.

The proof is a test that fires 50 concurrent holds at a tier with 5 tickets, against a real Postgres, five times over. Each run asserts exactly 5 holds succeed, the other 45 are refused as sold out, availability ends at 0 and the held quantity is exactly 5:

```console
$ npx vitest run tests/server/inventory.test.ts -t "no oversell under concurrency" --reporter=verbose
 ✓ tests/server/inventory.test.ts > placeHold > no oversell under concurrency (run 1) 143ms
 ✓ tests/server/inventory.test.ts > placeHold > no oversell under concurrency (run 2) 76ms
 ✓ tests/server/inventory.test.ts > placeHold > no oversell under concurrency (run 3) 68ms
 ✓ tests/server/inventory.test.ts > placeHold > no oversell under concurrency (run 4) 86ms
 ✓ tests/server/inventory.test.ts > placeHold > no oversell under concurrency (run 5) 79ms
 Test Files  1 passed (1)
      Tests  5 passed | 30 skipped (35)
```

**Paying late.** Confirmation (`src/server/payments/confirm.ts`) runs whether the Paystack webhook (signature checked) or the browser's return from Paystack gets there first, and both can arrive at once. It verifies the payment with Paystack before opening a transaction, then locks the order row and the tier row. An order that is already paid returns its existing tickets, so tickets are issued exactly once. A payment whose hold had lapsed is still honoured if enough tickets are free at that moment and the event is still published, hasn't started and is on the date the buyer chose (a sample event that rolled forward a week has a new date), all checked under the same lock. If not, or if the amount Paystack reports differs from what was held, the order is settled as `paid_unfulfilled` (or `failed` for a mismatch), a refund is requested after commit, and the order page explains what happened instead of showing a ticket.

## Tickets and the door

A ticket page is reached by its own unguessable link, separate from the ticket id. The QR encodes `ticketId.window.signature`, where `window` is the current 30-second slot and the signature is an HMAC over both, so the code changes every 30 seconds and a screenshot stops working within a minute. The scanner accepts the current and the previous window. Check-in is one conditional update (`SET checked_in_at = now() WHERE id = $1 AND checked_in_at IS NULL`), so two scanners can't both admit the same ticket; the second sees "Already used" with the time.

The scanner page works with a phone camera or, for a laptop demo, a pasted scan code (demo tickets have a "Copy scan code" button). It is limited to the organizer's own events, which for a visitor means their sandbox.

## Search evals

`evals/search.jsonl` holds 40 queries over the seed catalogue, each with a pinned "now", the filters it should parse to and the events that should be in the top five. `npm run eval` loads the seed relative to each line's "now", runs every query through the real search pipeline and reports parse accuracy per field, recall@5 and MRR.

**Fake-provider baseline.** This table is from `npm run eval -- --provider fake`, run at 2026-12-30 23:14 UTC. The fake model returns no filters at all, so in the parse-accuracy rows only the lines whose expected value is empty (no area, no category, not free-only) can score as correct. Those rows say nothing about a model. Recall@5 and MRR show what retrieval alone (hashed-word embeddings plus full-text) gets from the raw sentence. It is a floor and a check that the harness works, not a result.

| Measure | Result |
|---|---|
| Parse accuracy, areas | 14/39 (36%) |
| Parse accuracy, categories | 2/37 (5%) |
| Parse accuracy, maxPriceKobo | 0/4 (0%) |
| Parse accuracy, freeOnly | 2/6 (33%) |
| Parse accuracy, when | 0/19 (0%) |
| Recall@5 | 0.70 |
| MRR | 0.68 |
| Fallbacks | 0 of 40 |

A Gemini run paces itself to at most 9 model calls a minute (a query is up to three, so about 20 seconds a query and 14 minutes for the set), and exits with an error if any query fell back to keyword search, since such a run would not be measuring the model.

**Gemini numbers** come from the `Search eval` workflow (`.github/workflows/eval.yml`), which runs weekly and on demand once the `GEMINI_API_KEY` repository secret is set, and uploads its summary as an artifact. It has not run yet, so there are no Gemini figures here.

## Tests

- **Unit and integration (Vitest):** 633 tests in 46 files, run against a real Postgres (`ariya_test`), one file at a time, with every provider faked. They cover the concurrency and late-payment cases above, webhook and callback racing, LLM output that is valid JSON but breaks the domain, relative dates around midnight Lagos time, sandbox isolation in browse and search, rate limits, and the QR window.
- **End to end (Playwright):** `e2e/loop.spec.ts` drives a production build through the whole loop: start a demo sandbox, publish "Rooftop acoustic night" in Lekki, search "acoustic music in lekki" and find it with its "Only you can see this" badge, buy a ticket, copy its scan code, and paste it into the door scanner to get "Valid" and then "Already used". It uses its own database, `ariya_e2e`, which its global setup creates, migrates, empties and seeds on every run, so it can never collide with the Vitest database.
- **CI:** `.github/workflows/ci.yml` runs lint, typecheck, Vitest and a build in one job, and the Playwright test in a separate job with its own Postgres service.

## Known limits

These are deliberate trade-offs or known gaps, stated plainly.

- **Refunds are asked for once.** When an order ends `paid_unfulfilled` (the payment was confirmed after the hold lapsed, and the tier had sold out or the event had started, been unpublished or moved date), or a verified amount doesn't match what was held, the Paystack refund is requested once, after commit, and the outcome is stored on the order (`refund_status`). If Paystack refuses the request, the order page says the refund couldn't be started automatically: in test mode that no real money moved, otherwise to contact Paystack support at paystack.com/help with the order reference. Ariya has no support inbox of its own. A production version would write the refund to an outbox table in the same transaction and have a retrying job send it.
- **Confirmation email is sent once,** with an 8 second timeout and no retry. The outcome is stored on the order. The order page shows the tickets whatever happened to the email.
- **The vector and full-text indexes aren't used yet.** The HNSW (pgvector) and GIN indexes exist, but the hybrid query ranks inside a CTE of pre-filtered candidates, so at seed scale the planner doesn't use them. That is fine for hundreds of events. A production version would restructure the query, for example an index-ordered nearest-neighbour subquery per ranking, before the catalogue grew.
- **Sandboxes expire after 24 hours, and there is no public sign-up.** That is by design: anything strangers publish publicly would need moderation, so the public catalogue is seed data only and every visitor's events stay private to them.
- **Paystack is test mode only.** No real money moves, and there are no payouts, refunds on request, seat maps or transfers.
- **Tickets for Ariya's sample events last 24 hours.** The daily job clears visitor orders on the seed catalogue after a day, so the sample events stay on sale for the next visitor. The order page, the ticket page and the email say so ("Demo ticket: kept for 24 hours").
- **The scanner's camera path hasn't been tried on a real phone yet.** The automated tests check tickets through the paste field.

## Run it locally

You need Node 24 and Docker.

```bash
npm install
docker compose up -d                 # Postgres 17 + pgvector; creates ariya and ariya_test
cp .env.example .env.local           # works as is: every provider is fake
npm run db:migrate                   # migrates ariya (the dev database)
npm run db:migrate:test              # migrates ariya_test, for Vitest
npm run db:seed                      # 150 fictional Lagos events
npm run dev                          # http://localhost:3000
```

With the fakes, search parses no filters (so it ranks on your words alone), payments succeed straight away and email is recorded instead of sent.

```bash
npm run lint && npm run typecheck    # ESLint and tsc
npm test                             # Vitest, against ariya_test
npx playwright install chromium      # once
npm run e2e                          # Playwright; builds and serves on port 3200
npm run eval -- --provider fake      # search eval; writes evals/results/latest.md
```

Vitest and the eval both truncate `ariya_test`, so don't run them at the same time. The e2e test uses `ariya_e2e` and can run alongside either.

**Real search with Gemini.** Get an API key from [Google AI Studio](https://aistudio.google.com/apikey) and put these in `.env.local`, which is gitignored and must never be committed:

```bash
GEMINI_API_KEY=your-key
LLM_PROVIDER=gemini
```

Then run `npm run db:seed` again, so the stored event embeddings come from the same model as query embeddings. For production, add the same two variables in Vercel, and add `GEMINI_API_KEY` as a repository secret (Settings, Secrets and variables, Actions) for the weekly eval workflow.

## Deploy

Ariya is built for free tiers: Vercel Hobby for the app and the daily cron, Neon's free plan for Postgres with pgvector (it scales to zero and wakes in about a second), Gemini's free tier, Resend's free tier, and Paystack test mode.

1. **Neon.** Create a project and copy its **pooled** connection string (the host contains `-pooler`). Ariya uses the `pg` driver over TCP, which works through the pooler.
2. **Migrate and seed Neon** from your machine, with Neon's URL in the environment for just that command:

   ```bash
   DATABASE_URL='postgres://...neon.tech/...' npm run db:migrate
   DATABASE_URL='postgres://...neon.tech/...' LLM_PROVIDER=gemini GEMINI_API_KEY=your-key npm run db:seed
   ```

   Variables set on the command line win over `.env.local`. Neon's direct (non-pooled) URL is the safer choice for migrations if the pooler ever refuses one. Run `npm run db:migrate` against Neon again after any deploy that adds a migration in `drizzle/`; it applies only what is missing.
3. **Vercel.** Import the repository as a Next.js project and set these environment variables (the full list and their checks are in `src/lib/env.ts`):

   | Variable | Value |
   | --- | --- |
   | `DATABASE_URL` | Neon pooled connection string |
   | `IP_HASH_SECRET`, `QR_SECRET`, `SESSION_SECRET` | long random strings, for example `openssl rand -hex 32` each; production refuses any under 32 characters |
   | `CRON_SECRET` | another random string of 32 characters or more; Vercel sends it as `Authorization: Bearer ...` to the cron route |
   | `LLM_PROVIDER` | `gemini` |
   | `GEMINI_API_KEY` | from Google AI Studio |
   | `PAYMENT_PROVIDER` | `paystack` |
   | `PAYSTACK_SECRET_KEY` | your Paystack **test** secret key (`sk_test_...`) |
   | `EMAIL_PROVIDER` | `resend` |
   | `RESEND_API_KEY` | from Resend; it can be created before the domain is verified (see below) |
   | `APP_URL` | the deployment's public URL, for example `https://ariya.vercel.app` |
   | `LLM_DAILY_CAP`, `EMAIL_DAILY_CAP` | optional; default 200 model calls and 80 emails a day. Set `LLM_DAILY_CAP` from your Gemini free-tier numbers |
   | `PAYSTACK_ALLOW_LIVE` | leave unset. A key that doesn't start with `sk_test_` is refused unless this is `1` |

   `VERCEL_ENV` is set by Vercel. In production any `fake` provider is rejected the first time configuration is read, so every request that needs it fails. `EMAIL_PROVIDER` therefore has to be `resend` from the first production deploy, even before the email domain is verified.
4. **Cron.** `vercel.json` schedules `GET /api/cron/daily` at 04:00 UTC. With `CRON_SECRET` set, Vercel authenticates the call itself. The job rolls seed events forward by whole weeks so the catalogue never goes stale, deletes 24-hour-old sandboxes and visitors' seed orders, restores seed stock, marks lapsed holds expired and deletes search logs older than 30 days.
5. **Paystack.** In the Paystack dashboard (test mode), set the webhook URL to `https://<your domain>/api/paystack/webhook`. The callback URL is built from `APP_URL`.

## Email: DNS for ariya.tonyolori.com

Ticket emails are sent as `Ariya <tickets@ariya.tonyolori.com>`, from a subdomain so that Ariya's mail can't affect the reputation of the main domain. Until the domain is verified, Resend refuses to send from it: each ticket email fails, the order records its email status as `failed`, and the order page still shows the tickets. (Resend's shared test sender, which only delivers to the account owner, is not used.)

1. In Resend, go to Domains and add `ariya.tonyolori.com`.
2. Resend then shows the exact records to add at the DNS host for `tonyolori.com`. Copy the names and values from the Resend dashboard; don't type them from memory, because the DKIM key is unique to the domain. They are typically:
   - an **MX** record on the host `send.ariya`, for bounce handling;
   - an **SPF TXT** record on `send.ariya`;
   - a **DKIM TXT** record on `resend._domainkey.ariya`;
   - optionally a **DMARC TXT** record on `_dmarc.ariya`, starting with a monitoring policy (`p=none`).
3. Create a Resend API key and set `RESEND_API_KEY` and `EMAIL_PROVIDER=resend` in Vercel. This can be done before the domain verifies, and the deploy isn't blocked; ticket emails are recorded as `failed` until Resend shows the domain as verified, and send normally from then on.

Demo-sandbox orders never send email: a sandbox event's title is a visitor's own text, and it shouldn't go out from this domain.
