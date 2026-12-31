import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/tickets/[viewKey]/qr/route";
import { ipHash } from "@/lib/hash";
import { db } from "@/server/db/client";
import { tickets } from "@/server/db/schema";
import { placeHold } from "@/server/inventory";
import { confirmOrder } from "@/server/payments/confirm";
import { qrToken } from "@/server/tickets";

import { makeEvent, makeTier, resetDb } from "../helpers/db";

/** The first instant of a QR window. */
const WINDOW_START = new Date("2030-01-02T10:00:00Z");

async function soldTicket() {
  const event = await makeEvent();
  const tier = await makeTier(event.id, { priceKobo: 0 });
  const hold = await placeHold({
    tierId: tier.id,
    quantity: 1,
    buyerName: "Ada Obi",
    buyerEmail: "ada@example.com",
    ipHash: ipHash("10.0.0.1"),
  });
  if (!hold.ok) throw new Error(hold.reason);
  await confirmOrder(hold.reference, undefined, { skipVerify: true });
  const [ticket] = await db.select().from(tickets).where(eq(tickets.eventId, event.id));
  return ticket;
}

const qr = (viewKey: string) =>
  GET(new NextRequest(`http://localhost:3000/api/tickets/${viewKey}/qr`), {
    params: Promise.resolve({ viewKey }),
  });

beforeEach(resetDb);
afterEach(() => vi.useRealTimers());

describe("GET /api/tickets/[viewKey]/qr", () => {
  it("answers 404, uncached, for an unknown view key", async () => {
    const res = await qr("no-such-key");

    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("returns the current token and when it next changes, uncached", async () => {
    const ticket = await soldTicket();
    vi.useFakeTimers({ toFake: ["Date"], now: WINDOW_START.getTime() + 12_000 });

    const res = await qr(ticket.viewKey);

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      token: qrToken(ticket.id, new Date()),
      refreshInMs: 18_000,
      checkedIn: false,
      checkedInAt: null,
    });
  });

  it("gives a new token in the next window", async () => {
    const ticket = await soldTicket();
    vi.useFakeTimers({ toFake: ["Date"], now: WINDOW_START.getTime() });
    const first = await (await qr(ticket.viewKey)).json();

    vi.setSystemTime(WINDOW_START.getTime() + 29_999);
    const same = await (await qr(ticket.viewKey)).json();
    vi.setSystemTime(WINDOW_START.getTime() + 30_000);
    const next = await (await qr(ticket.viewKey)).json();

    expect(first.refreshInMs).toBe(30_000);
    expect(same.token).toBe(first.token);
    expect(same.refreshInMs).toBe(1);
    expect(next.token).not.toBe(first.token);
    expect(next.token).toMatch(new RegExp(`^${ticket.id}\\.\\d+\\.[\\w-]{22}$`));
  });

  it("says when the ticket has been used, and that it's live again after an undo", async () => {
    const ticket = await soldTicket();
    const at = new Date("2030-01-04T19:42:00Z");
    await db.update(tickets).set({ checkedInAt: at }).where(eq(tickets.id, ticket.id));

    // The time lets the page's door panel say when, without a reload.
    expect(await (await qr(ticket.viewKey)).json()).toMatchObject({ checkedIn: true, checkedInAt: at.toISOString() });

    await db.update(tickets).set({ checkedInAt: null }).where(eq(tickets.id, ticket.id));
    expect(await (await qr(ticket.viewKey)).json()).toMatchObject({ checkedIn: false, checkedInAt: null });
  });
});
