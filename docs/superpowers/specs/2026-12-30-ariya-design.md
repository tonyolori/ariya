# Ariya: design

Date: 2026-12-30
Status: approved by Tony, 2026-12-30

## Intent and the why

Ariya is an event-ticketing platform for Lagos, in the spirit of Tix Africa and DOT TIX (tix.dot360.co), with one thing those don't have: attendees find events by asking in plain language ("something chill in Lekki this Friday, live music, under ₦10k").

It is a **portfolio piece and proof of work**. It will have no real users for a while. Its audience is hiring managers for AI Engineer and AI Product Engineer roles. It should convince them of two things:

1. **Tony builds backends that hold up under real-world conditions**: checkout that can't oversell when people buy at the same moment, idempotent payment webhooks, and tickets that can't be faked or reused at the door.
2. **Tony makes LLM features reliable enough for production**: validated structured output, grounded answers, fallbacks, cost controls, and measured retrieval quality (evals).

Point 2 is the headline. Point 1 shows that the AI sits inside a real product, not a demo.

## Goals

- One complete, polished loop: **organizer creates an event → attendee finds it (AI search) → buys a ticket → gets a QR ticket → it is scanned at the door**.
- AI search that is useful, can't invent events, and keeps working when the LLM fails.
- Runs at **$0 per month** indefinitely while there is no traffic, with no "wait a minute while it wakes up" for a visitor.
- The demo still works months later without anyone touching it. Events stay in the future and the database doesn't expire.
- A recruiter can try every part without signing up for anything.

## Non-goals (v1)

Seat maps, real money, organizer payouts, resale and transfers, refunds, promo/promoter codes, WhatsApp delivery, team roles, a native mobile app, offline scanning, multi-currency, multi-turn search conversations ("show me cheaper ones"). Several of these are good later additions. None is needed to make the point.

## Anti-goals (failure even if it technically works)

- It reads as a toy CRUD app with a chatbot bolted on.
- A recruiter's first click hits a spinner, an error, or an empty or out-of-date event list.
- The AI recommends an event that doesn't exist, or a sold-out or past one, as available.
- A public link lets strangers run up an API bill, or the API key leaks.
- The demo silently breaks after 30 days (expired database, every event in the past).
- It copies DOT TIX or Tix Africa branding or text. Ariya has its own name and look.

## Constraints

- **Free hosting only.** Free-tier facts were checked on 2026-12-30 (sources at the end):
  - Render's free Postgres is deleted after 30 days, and its free web services sleep after 15 minutes and take about a minute to wake. Not used.
  - Supabase's free plan pauses a project after 7 days of low activity. Not used.
  - Neon's free plan never expires, includes pgvector, has 1 GB storage and 100 CU-hours per month, and scales to zero after 5 minutes, waking in about a second. **Used.**
  - Vercel Hobby is free and is for non-commercial use. If Ariya ever sells real tickets, it moves to Vercel Pro (about $20 a month).
  - Gemini's API free tier covers both text generation and `gemini-embedding-001`. Its limits are set per project in AI Studio and can change without notice, so the design must survive 429s.
- **Language:** TypeScript (Tony asked for "something simple like JavaScript").
- Nothing is published, pushed or deployed without Tony's explicit OK.

## Approaches considered

All three options use Neon Postgres + pgvector and Gemini, because the free databases elsewhere expire or pause.

1. **Next.js (App Router) on Vercel. Chosen.** One TypeScript app serves both the frontend and the API. Pages load instantly and nothing sleeps for a minute. $0 now, and it scales if traffic ever comes. Seat-hold expiry is checked by timestamp at read time, so no background worker is needed. Trade-off: the Hobby plan is non-commercial.
2. **Node/Express API on Render + Neon.** The simplest mental model: one always-running server. Rejected because it sleeps after 15 minutes and takes about a minute to wake. A keep-alive ping hides that but uses up the whole month's free hours on this one app.
3. **React frontend on Vercel + API on Render.** Pages load instantly and show "warming up" while the API wakes. Rejected: two deployments and two sets of configuration, with little added to the story the portfolio tells.

**Tony picked option 1.**

## Decided by Tony

- Event ticketing, not support ticketing, with AI on top.
- The AI helps **attendees find events by asking in plain language**.
- Name: **Ariya**.
- TypeScript, hosted for cost efficiency over the long run: Next.js on Vercel with Neon and Gemini.
- Email is sent from his domain, tonyolori.com.
- Scope: one complete loop with two parts built to production standard (checkout that can't oversell, and the AI search). Everything else is left out or saved for later. Tony accepted this shape when it was played back to him.

## The design

Everything in this section is Claude's proposal unless it is listed above under "Decided by Tony". Items marked *(builder's call)* can be changed freely.

### Users and access

- **Attendees** don't need an account. Checkout asks for a name and an email. The ticket shows on screen right after payment, and a copy goes by email.
- **Organizers.** v1 has **no public organizer sign-up**. Anything a stranger publishes would need moderation, and moderation is out of scope. The public catalogue is the seed data only. *(Claude's call, from the builder check.)*
- **Demo sandbox.** "Try as demo organizer" creates a **private, throwaway organizer per visitor**, tied to a signed cookie. There is no shared account, so visitors never see or edit each other's work.
  - The sandbox starts with **two private copies of seed events**, pre-filled with sales and check-ins, so the dashboard looks real from the first click.
  - Events the visitor creates or copies are visible **only to that visitor**, in browse and in AI search, with a "Only you can see this" badge. So the full loop works with their own event: create → find with AI search → buy → scan.
  - Public seed events are read-only to everyone.
  - Sandboxes and everything in them (events, orders, tickets) are deleted after 24 hours.
  - Creating events is limited to about 10 per sandbox per day, because each publish spends embedding quota.
- **Door staff** use the scanner page. It is reached from the organizer dashboard and limited to that organizer's events, which for a visitor means their sandbox events. A "paste ticket code" field sits next to the camera for visitors on a laptop.

### Core loop

1. **Create event.** The organizer enters title, description, category, tags, venue, area (a fixed list of Lagos areas, such as Lekki, Victoria Island, Ikoyi, Yaba, Ikeja, Surulere), start and end time, a cover image (or a generated category gradient), and one or more ticket tiers (name, price in kobo, capacity, max 10 per order). Publishing an event computes its embedding.
2. **Discover.** The home page has a search box with sample prompts and a browsable list (upcoming, by category or area). See AI search below.
3. **Checkout.** The attendee chooses a tier and quantity. Ariya places a **hold** for 10 minutes and sends them to Paystack (test mode). The page shows Paystack's published test card so a recruiter can finish.
4. **Confirm.** Paystack's webhook (verified by signature), or the callback after a server-side verify call, marks the order paid and issues tickets. Both paths are idempotent on the Paystack reference.
5. **Ticket.** A ticket page per ticket, reached by an unguessable link, shows the QR code and a download button. An email with the link goes to the buyer (see Email).
6. **Scan.** The scanner page uses the phone camera and returns one of: valid (marks it checked in), already used (with the time), wrong event, or invalid.

### Checkout that can't oversell

- Inventory is general admission per tier. There are no seat maps, which matches the reference sites.
- `available = capacity − sold − (active holds)`, where a hold is active if `status = 'pending' AND expires_at > now()`.
- Placing a hold runs in **one transaction that locks the tier row** (`SELECT … FOR UPDATE`), recomputes availability and inserts the hold only if enough remain. This serialises concurrent buyers of the same tier without a queue or Redis. The Neon serverless driver's WebSocket `Pool` supports interactive transactions. The HTTP driver doesn't, so it must not be used here.
- Expired holds need no job. They simply stop counting. The daily cron marks them `expired` for tidiness only.
- **Late payment**: a payment that arrives after its hold expired is accepted if enough capacity is still free at that moment, checked under the same lock. Otherwise the order is marked `paid_unfulfilled`, Paystack's refund API is called (test mode), and the attendee sees an explanation. This edge case is worth mentioning in the README.
- **Proof**: an automated test fires 50 concurrent hold requests at a tier with 5 left and asserts exactly 5 succeed and `sold` never exceeds `capacity`. That test result goes in the README.

### Tickets and door check-in

- Each ticket has a random ID. The QR code encodes `ticketId.window.signature`, where `signature = HMAC(secret, ticketId + window)` and `window` is the current 30-second time slot. The ticket page re-renders the QR every 30 seconds, so a screenshot stops working after a minute. The scanner accepts the current and previous window.
- Check-in is a single conditional update (`… SET checked_in_at = now() WHERE id = $1 AND checked_in_at IS NULL`), so two scanners can't both admit the same ticket.
- Scanner page: a browser QR library, mobile-first, large colour-coded results, and a running count of how many people are checked in out of how many tickets were sold.

### AI search

The flow for a query such as *"something chill in Lekki this Friday, live music, under ₦10k"*:

1. **Understand.** Gemini turns the text into filters using structured output (a JSON schema), and the result is validated with Zod: `dateFrom`, `dateTo` (relative dates resolved against the current date in Africa/Lagos), `areas[]`, `maxPriceKobo`, `categories[]`, `freeText` (the "vibe" part, such as "chill, live music"). Invalid or unparseable output means the query goes to the fallback. Output is never repaired by guessing.
2. **Retrieve.** One SQL query applies the hard filters (date, area, price, category, published, not sold out, in the future). It then ranks by **hybrid search**: pgvector cosine similarity on `freeText` (HNSW index), plus Postgres full-text search, merged with reciprocal rank fusion. The result is the top 10.
3. **Answer.** A second, small Gemini call writes a one-line reason for each of the top 5 ("Acoustic set on a rooftop in Lekki, ₦7,500"). It sees only those events' fields, and any reason that names an event ID not in the list is dropped. If that call fails, results are shown without reasons.
4. **Show the working.** The parsed filters appear as removable chips ("Lekki ×", "Fri 2 Jan ×", "≤ ₦10,000 ×"), so the user can see and correct what the AI understood. Removing a chip re-runs retrieval without another LLM call.

**Fallback.** If the LLM times out (after about 4 seconds), returns a 429 or errors, or the daily budget is used up, the search runs as plain full-text over the same table with a small rule-based date/price parser. A subtle notice reads "Smart search is resting; showing keyword results." The page always returns results.

**Cost guard.**
- Gemini's free tier means no bill. The guard is mainly against exhausting quota and against abuse.
- Per-visitor limit: about 20 smart searches per hour per hashed IP. Global daily cap: a counter in Postgres, set comfortably below the free-tier daily limit.
- Identical normalised queries are cached for 10 minutes, keyed on query text and date.
- The API key stays in Vercel environment variables, and the LLM is called only server-side.
- The model sits behind a small `LLMProvider` interface, so it can be swapped for a paid model or another provider in one file.

**Embeddings.** `gemini-embedding-001` with a reduced output dimension *(builder's call: 768)*. Events are embedded when they are published or edited. The query's `freeText` is embedded per search and cached the same way as above.

**Search logging.** Each search records the query, parsed filters, which path ran (smart or fallback), latency and result IDs, with the hashed IP only. These logs feed a small `/insights` page: fallback rate, p50/p95 latency, search volume, and the most common parsed filters (top areas and categories). The page shows **aggregates only, never strangers' raw query text**. Raw queries are kept 30 days for Tony's own eval work. That page is useful in interviews.

### Evals

- A committed `evals/search.jsonl` file holds about 40 queries over the seed data. Each records the expected parsed filters and the IDs of events that should appear in the top 5.
- An `npm run eval` script reports filter-parse accuracy (per field), recall@5 and MRR, and writes a markdown summary.
- CI (GitHub Actions) runs unit tests on every push with the LLM mocked. The real eval runs on demand and weekly through a manually triggered workflow, so the free quota isn't spent on every commit. The latest eval summary goes in the README.

### Seed data and keeping the demo alive

- About **150 fictional Lagos events**: real neighbourhoods, fictional venues and organisers, a mix of categories (music, comedy, tech, food, art, faith, nightlife, sports, family), prices from free to ₦50k, and some deliberately sold out or nearly sold out. Generated once by a script and committed as JSON, so the data is reviewable and deterministic.
- A **daily Vercel cron** (Hobby allows daily cron jobs) keeps the catalogue alive:
  - **Rolls dates forward by whole weeks**, so an event keeps its day of the week (a Sunday event stays on a Sunday). The catalogue therefore always spans roughly the next 8 weeks.
  - **Resets stock.** Each seed tier keeps a `baseline_sold`. Orders and tickets that visitors bought for seed events are deleted after 24 hours, and `sold` returns to the baseline, so "nearly sold out" events never end up permanently sold out.
  - Deletes 24-hour-old sandboxes and marks expired holds.
- **Hold abuse**: about 5 active holds per hashed IP, so a script can't make the catalogue look sold out for 10 minutes at a time. *(Claude's call.)*
- The daily cron also wakes the database once a day. Nothing depends on that. It just makes the first visit after a quiet spell faster.

### Email

- **Decided by Tony:** email is sent from his domain, **tonyolori.com**, through Resend.
- *Claude's call:* send from a sending subdomain, `ariya.tonyolori.com` (for example `tickets@ariya.tonyolori.com`), so problems with Ariya's mail can't damage the reputation of Tony's main domain.
- Tony adds the DNS records Resend asks for (SPF, DKIM, and optionally DMARC). The builder lists them in the README. The builder cannot do this step.
- The only email in v1 is ticket confirmation, which contains the ticket link and no buyer-supplied free text beyond the name, length-limited and escaped.
- Limits, so strangers can't use Ariya to spam people:
  - about 3 ticket emails per hour per hashed IP;
  - a global daily cap below Resend's free daily limit.
- When a limit is hit, the purchase still succeeds and the ticket is shown on screen. The page says the email was skipped.

### Data model (sketch, *builder's call* on details)

- `organizers` (id, name, email, is_demo)
- `events` (id, organizer_id, title, description, category, tags[], venue, area, starts_at, ends_at, cover, status, is_demo, embedding vector, search tsvector)
- `ticket_tiers` (id, event_id, name, price_kobo, capacity, sold)
- `orders` (id, tier_id, quantity, buyer_name, buyer_email, status: pending | paid | expired | failed | paid_unfulfilled, expires_at, paystack_reference unique, created_at)
- `tickets` (id, order_id, event_id, tier_id, checked_in_at)
- `search_logs`, `usage_counters`

### Stack (Claude's call)

Next.js App Router + TypeScript, Drizzle ORM + Neon serverless driver, Zod, Tailwind CSS, a signed-cookie demo session (no Auth.js needed while there is no public sign-up), Resend free tier for email from `ariya.tonyolori.com`, Paystack test mode, Vitest (unit and the concurrency test against a real Postgres branch), Playwright (one end-to-end test of the full loop), GitHub Actions.

### Portfolio deliverables

- A public GitHub repo with a README: a one-paragraph pitch, the live link, an architecture diagram, "how search works", "how overselling is prevented", the latest eval numbers and the concurrency-test result, and how to run it locally.
- A live demo on Vercel with sample prompts on the home page and a "Try as demo organizer" button.
- The `/insights` page.

## Left to the builder

How free (₦0) tickets skip Paystack. Keeping the ticket-page link separate from the ID inside the QR. Pinning "today" in evals so date queries give the same result every run. Visual design and the component library. Exact folder structure. Exact rate-limit numbers and timeouts within the ranges above. The QR library. Image handling for organizer uploads (a URL field is acceptable for v1). How seed events are generated. The embedding dimension. Migration tooling. Error page design.

## Sources (free-tier facts, checked 2026-12-30)

- Render free tier: https://render.com/docs/free and https://render.com/articles/do-render-apps-sleep-or-have-cold-starts
- Neon free plan and limits: https://neon.com/docs/introduction/free-plan and https://neon.com/docs/introduction/limits
- Supabase pausing: https://supabase.com/docs/guides/platform/free-project-pausing
- Gemini rate limits: https://ai.google.dev/gemini-api/docs/rate-limits
