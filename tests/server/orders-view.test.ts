import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { ipHash } from "@/lib/hash";
import { db } from "@/server/db/client";
import { tickets } from "@/server/db/schema";
import { placeHold } from "@/server/inventory";
import { orderByReference, ticketByViewKey, ticketCode } from "@/server/orders-view";
import { confirmOrder } from "@/server/payments/confirm";

import { makeEvent, makeTier, resetDb } from "../helpers/db";

async function hold(quantity = 2) {
  const event = await makeEvent({ title: "Jazz Night", venue: "Blue Room", area: "Ikoyi" });
  const tier = await makeTier(event.id, { name: "VIP", priceKobo: 500_000 });
  const placed = await placeHold({
    tierId: tier.id,
    quantity,
    buyerName: "Ada Obi",
    buyerEmail: "ada@example.com",
    ipHash: ipHash("10.0.0.1"),
  });
  if (!placed.ok) throw new Error(placed.reason);
  return { event, reference: placed.reference };
}

beforeEach(resetDb);

describe("orderByReference", () => {
  it("shows a pending order without tickets", async () => {
    const { reference } = await hold();

    expect(await orderByReference(reference)).toMatchObject({
      reference,
      status: "pending",
      quantity: 2,
      amountKobo: 1_000_000,
      tierName: "VIP",
      emailStatus: null,
      event: { title: "Jazz Night", venue: "Blue Room", area: "Ikoyi", isDemo: false },
      ticketViewKeys: [],
    });
  });

  it("reads a pending order whose hold has lapsed as expired", async () => {
    const { reference } = await hold();
    const later = new Date(Date.now() + 11 * 60_000);

    expect(await orderByReference(reference, later)).toMatchObject({ status: "expired" });
    expect(await orderByReference(reference)).toMatchObject({ status: "pending" });
  });

  it("lists every ticket of a paid order, with the email outcome", async () => {
    const { reference } = await hold();
    await confirmOrder(reference);

    const order = await orderByReference(reference);

    expect(order).toMatchObject({ status: "paid", emailStatus: "sent" });
    expect(order!.ticketViewKeys).toHaveLength(2);
  });

  it("finds nothing for an unknown reference", async () => {
    expect(await orderByReference("ariya-nope")).toBeNull();
  });
});

describe("ticketByViewKey", () => {
  it("returns the ticket, its event and a door code", async () => {
    const { event, reference } = await hold(1);
    await confirmOrder(reference);
    const [ticket] = await db.select().from(tickets).where(eq(tickets.eventId, event.id));

    expect(await ticketByViewKey(ticket.viewKey)).toMatchObject({
      id: ticket.id,
      code: ticketCode(ticket.id),
      checkedInAt: null,
      tierName: "VIP",
      buyerName: "Ada Obi",
      event: { title: "Jazz Night", slug: event.slug, category: "music" },
    });
    expect(await ticketByViewKey("nope")).toBeNull();
  });
});

describe("ticketCode", () => {
  it("is the first eight hex digits of the id, grouped", () => {
    expect(ticketCode("1a2b3c4d-5e6f-4000-8000-000000000000")).toBe("ARY-1A2B-3C4D");
  });
});
