# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Attendees in Lagos** looking for something to do: a night out, a brunch, a tech meetup, a Sunday service, a comedy show. They usually know the vibe, the area and the budget before they know an event name, and they're often on a phone.
- **Organizers** who list events, sell tiered tickets and scan them at the door. In v1 these are demo visitors in a private sandbox, not real businesses.
- **Recruiters and hiring managers** evaluating Tony (the builder) for AI-engineer roles. They judge Ariya as a real product first. Technical visitors also want to see how the AI works.

## Product Purpose

Ariya is an event-ticketing platform for Lagos whose headline feature is plain-language search: "something chill in Lekki this Friday, live music, under ₦10k" becomes structured filters plus hybrid semantic and keyword retrieval, with a short grounded reason per result. It also covers checkout (Paystack test mode), tickets with rotating QR codes, email delivery, an organizer dashboard and a door scanner.

Success: a visitor finds a fitting event from one sentence, buys a ticket and holds a working QR in under a minute, and a recruiter comes away convinced the AI and the engineering are real.

It is a portfolio proof of work, running on free hosting with no real users yet.

## Positioning

Attendees can describe the night they want instead of filtering a catalogue. The AI's understanding is visible and correctable: understood filters appear as removable chips, and every result says why it matches in terms drawn from the event itself. The search degrades gracefully to rule-based search when the model is unavailable, and says so.

## Operating Context

- Mobile-first browsing in Lagos. Prices are in Naira; times are Africa/Lagos (WAT).
- Neighbourhoods (Lekki, Victoria Island, Ikeja, Yaba, Surulere, Ikoyi and others) are how people think about where to go.
- Payments run in Paystack test mode, and the test card is shown on the page.
- "Try the organizer demo" gives each visitor a private sandbox that deletes itself after 24 hours. There is no public organizer sign-up.
- Door scanning happens on a phone at an event entrance.

## Capabilities and Constraints

- Next.js 16 App Router, TypeScript, Tailwind CSS 4, Postgres with pgvector, Gemini for parsing and embeddings, Paystack, Resend. Hosting is Vercel Hobby plus Neon free tier.
- The AI layer has rate limits and a daily cap. When the model is down or out of quota, search falls back to keyword search with a notice.
- Holds last 10 minutes. There are at most 10 tickets per order, and buyer names are at most 80 characters.
- Ticket QR codes rotate every 30 seconds.
- Email is sent from `tickets@ariya.tonyolori.com`. Demo-sandbox events never send email.
- All events are fictional seed data that rolls forward daily. There are no real venues, brands or artists.

## Brand Commitments

- The name is **Ariya**. There are no existing logo, colour or font assets; the visual world is designed fresh.
- **Voice:** warm Lagos English. Plain and friendly, with local reference points (areas, owambe, Friday nights) and no forced slang or Pidgin.
- No DOT TIX or Tix Africa branding, layout or copy.

## Evidence on Hand

- 150 fictional seed events in `seed/events.json`.
- There are no testimonials, customers, press, metrics or partner logos. Do not invent any.
- There is no event photography yet. Organizer image upload is a URL field.

## Product Principles

1. Show the AI's understanding, and let people correct it.
2. Never hide failure: fallback search, skipped emails and sold-out-while-paying all say so plainly.
3. Every flow works end to end on a phone in under a minute.
4. Be real enough to trust: honest test-mode labelling and no fake social proof.
5. Give technical visitors a way to see how it works, without getting in the attendee's way.

## Accessibility & Inclusion

- WCAG 2.2 AA.
- Full keyboard and screen-reader support, with search results and status changes announced.
- Respect reduced-motion settings.
- The scanner must be readable at arm's length in bright or dim venues.
