import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";

import { db } from "@/server/db/client";
import { orders, tickets } from "@/server/db/schema";
import { organizerEvent, organizerEvents } from "@/server/organizer";
import { makeEvent, makeTier, resetDb } from "../helpers/db";
import { makeSandbox } from "../helpers/sandbox";

type Sandbox = Awaited<ReturnType<typeof makeSandbox>>;
const session = ({ sandboxId, organizerId }: Sandbox) => ({
  sandboxId,
  organizerId,
  expiresAt: new Date(Date.now() + 3_600_000),
});

/** An order in the given state, with one ticket per seat when it is paid. */
async function order(
  tier: { id: string; eventId: string; priceKobo: number },
  quantity: number,
  status: "paid" | "failed" | "pending" = "paid",
  checkedIn = 0,
) {
  const [placed] = await db
    .insert(orders)
    .values({
      tierId: tier.id,
      eventId: tier.eventId,
      quantity,
      amountKobo: tier.priceKobo * quantity,
      buyerName: "Ada",
      buyerEmail: "ada@example.com",
      ipHash: "x",
      status,
      expiresAt: new Date(),
      paymentReference: `ariya-${randomUUID()}`,
      // A refunded mismatch keeps its paidAt: revenue must go by status alone.
      paidAt: status === "pending" ? null : new Date(),
    })
    .returning();
  if (status !== "paid") return;
  await db.insert(tickets).values(
    Array.from({ length: quantity }, (_, index) => ({
      orderId: placed.id,
      eventId: tier.eventId,
      tierId: tier.id,
      viewKey: randomUUID(),
      checkedInAt: index < checkedIn ? new Date() : null,
    })),
  );
}

let mine: Sandbox;
let theirs: Sandbox;

beforeEach(async () => {
  await resetDb();
  mine = await makeSandbox();
  theirs = await makeSandbox();
});

describe("organizerEvents", () => {
  it("lists the sandbox's events soonest first, with sales by tier and check-ins", async () => {
    const later = await makeEvent({
      ...mine,
      title: "Later",
      startsAt: new Date("2030-02-01T19:00:00+01:00"),
      endsAt: new Date("2030-02-01T23:00:00+01:00"),
    });
    const sooner = await makeEvent({ ...mine, title: "Sooner" });
    const regular = await makeTier(sooner.id, { name: "Regular", priceKobo: 500_000, capacity: 100, sold: 3 });
    const vip = await makeTier(sooner.id, { name: "VIP", priceKobo: 2_000_000, capacity: 10, sold: 1 });
    await order(regular, 2, "paid", 1);
    await order(regular, 1, "paid", 1);
    await order(regular, 4, "failed");
    await order(regular, 1, "pending");
    await order(vip, 1);
    await makeTier(later.id, { name: "Free", priceKobo: 0, capacity: 50 });

    const listed = await organizerEvents(session(mine));

    expect(listed.map((event) => event.title)).toEqual(["Sooner", "Later"]);
    expect(listed[0]).toMatchObject({
      id: sooner.id,
      slug: sooner.slug,
      status: "published",
      sold: 4,
      capacity: 110,
      revenueKobo: 3_500_000,
      checkIns: { checkedIn: 2, sold: 4 },
      tiers: [
        { name: "Regular", priceKobo: 500_000, capacity: 100, sold: 3, revenueKobo: 1_500_000 },
        { name: "VIP", priceKobo: 2_000_000, capacity: 10, sold: 1, revenueKobo: 2_000_000 },
      ],
    });
    expect(listed[1]).toMatchObject({ sold: 0, revenueKobo: 0, checkIns: { checkedIn: 0, sold: 0 } });
  });

  it("never lists another sandbox's events or public ones", async () => {
    await makeEvent({ ...theirs, title: "Theirs" });
    await makeEvent({ title: "Public seed", isSeed: true });

    expect(await organizerEvents(session(mine))).toEqual([]);
  });
});

describe("organizerEvent", () => {
  it("is the sandbox's own event with its sales", async () => {
    const event = await makeEvent({ ...mine });
    const tier = await makeTier(event.id, { sold: 2 });
    await order(tier, 2, "paid", 2);

    expect(await organizerEvent(session(mine), event.id)).toMatchObject({
      id: event.id,
      checkIns: { checkedIn: 2, sold: 2 },
      revenueKobo: 1_500_000,
    });
  });

  it("is null for another sandbox's event, a public event, a malformed or unknown id", async () => {
    const other = await makeEvent({ ...theirs });
    const seed = await makeEvent({ isSeed: true });
    // An organizer id from the session alone is not enough: the sandbox must match too.
    const forged = { ...session(mine), organizerId: theirs.organizerId };

    expect(await organizerEvent(session(mine), other.id)).toBeNull();
    expect(await organizerEvent(session(mine), seed.id)).toBeNull();
    expect(await organizerEvent(forged, other.id)).toBeNull();
    expect(await organizerEvent(session(mine), "not-a-uuid")).toBeNull();
    expect(await organizerEvent(session(mine), randomUUID())).toBeNull();
  });
});
