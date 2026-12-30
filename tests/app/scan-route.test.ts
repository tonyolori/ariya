import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";

import { POST } from "@/app/api/scan/route";
import { db } from "@/server/db/client";
import { orders, tickets } from "@/server/db/schema";
import { qrToken } from "@/server/tickets";
import { makeEvent, makeTier, resetDb } from "../helpers/db";
import { makeSandbox } from "../helpers/sandbox";

const post = (body: unknown, cookie?: string) =>
  POST(
    new NextRequest("http://localhost:3000/api/scan", {
      method: "POST",
      headers: { "content-type": "application/json", ...(cookie && { cookie }) },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

/** One paid ticket for the event; returns its id. */
async function ticketFor(event: { id: string }): Promise<string> {
  const tier = await makeTier(event.id, { name: "VIP", sold: 1 });
  const [order] = await db
    .insert(orders)
    .values({
      tierId: tier.id,
      eventId: event.id,
      quantity: 1,
      amountKobo: tier.priceKobo,
      buyerName: "Ada Obi",
      buyerEmail: "ada@example.com",
      ipHash: "x",
      status: "paid",
      expiresAt: new Date(),
      paidAt: new Date(),
      paymentReference: `ariya-${randomUUID()}`,
    })
    .returning();
  const [ticket] = await db
    .insert(tickets)
    .values({ orderId: order.id, eventId: event.id, tierId: tier.id, viewKey: randomUUID() })
    .returning();
  return ticket.id;
}

const checkedIn = async (ticketId: string) =>
  (await db.select().from(tickets).where(eq(tickets.id, ticketId)))[0].checkedInAt;

let mine: Awaited<ReturnType<typeof makeSandbox>>;
let theirs: Awaited<ReturnType<typeof makeSandbox>>;

beforeEach(async () => {
  await resetDb();
  mine = await makeSandbox();
  theirs = await makeSandbox();
});

describe("POST /api/scan", () => {
  it("admits a ticket once, then says when it was used, with the running count", async () => {
    const event = await makeEvent({ sandboxId: mine.sandboxId, organizerId: mine.organizerId });
    const ticketId = await ticketFor(event);
    const token = qrToken(ticketId);

    const first = await post({ token, eventId: event.id }, mine.cookie);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({
      result: "valid",
      ticket: { tierName: "VIP", buyerName: "Ada Obi" },
      stats: { checkedIn: 1, sold: 1 },
    });

    const second = await post({ token, eventId: event.id }, mine.cookie);
    const body = await second.json();
    expect(body).toMatchObject({ result: "already_used", stats: { checkedIn: 1, sold: 1 } });
    expect(new Date(body.checkedInAt)).toEqual(await checkedIn(ticketId));
  });

  it("says invalid for text that is not a ticket, and wrong_event for another of the visitor's events", async () => {
    const event = await makeEvent({ sandboxId: mine.sandboxId, organizerId: mine.organizerId });
    const other = await makeEvent({ sandboxId: mine.sandboxId, organizerId: mine.organizerId });
    const ticketId = await ticketFor(other);

    expect(await (await post({ token: "ARY-1234-ABCD", eventId: event.id }, mine.cookie)).json()).toEqual({
      result: "invalid",
      stats: { checkedIn: 0, sold: 0 },
    });
    expect(await (await post({ token: qrToken(ticketId), eventId: event.id }, mine.cookie)).json()).toEqual({
      result: "wrong_event",
      stats: { checkedIn: 0, sold: 0 },
    });
    expect(await checkedIn(ticketId)).toBeNull();
  });

  it("answers not found for another sandbox's event or a public one, without counts or a check-in", async () => {
    const theirEvent = await makeEvent({ sandboxId: theirs.sandboxId, organizerId: theirs.organizerId });
    const theirTicket = await ticketFor(theirEvent);
    const seed = await makeEvent({ isSeed: true });
    const seedTicket = await ticketFor(seed);

    for (const [eventId, ticketId] of [
      [theirEvent.id, theirTicket],
      [seed.id, seedTicket],
    ]) {
      const res = await post({ token: qrToken(ticketId), eventId }, mine.cookie);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: "not_found" });
      expect(await checkedIn(ticketId)).toBeNull();
    }
  });

  it("refuses a visitor without a demo session", async () => {
    const event = await makeEvent({ sandboxId: mine.sandboxId, organizerId: mine.organizerId });
    const ticketId = await ticketFor(event);

    const res = await post({ token: qrToken(ticketId), eventId: event.id });

    expect(res.status).toBe(401);
    expect(await checkedIn(ticketId)).toBeNull();
  });

  it("answers a malformed body as a bad request", async () => {
    for (const body of ["{nope", { token: 5, eventId: "x" }, { token: "a".repeat(201), eventId: "x" }, {}]) {
      const res = await post(body, mine.cookie);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid" });
    }
  });
});
