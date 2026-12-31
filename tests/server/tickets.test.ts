import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { ipHash } from "@/lib/hash";
import { db } from "@/server/db/client";
import { tickets } from "@/server/db/schema";
import { placeHold } from "@/server/inventory";
import { confirmOrder } from "@/server/payments/confirm";
import { checkIn, checkInStats, qrToken, undoCheckIn } from "@/server/tickets";

import { makeEvent, makeTier, resetDb } from "../helpers/db";

const WINDOW_MS = 30_000;
/** The first instant of a QR window, so offsets from it are exact. */
const NOW = new Date("2030-01-04T19:00:00Z");
const later = (ms: number) => new Date(NOW.getTime() + ms);
const NOBODY = "00000000-0000-4000-8000-000000000000";

/** A published event with `quantity` paid-for tickets. */
async function sell(quantity = 1) {
  const event = await makeEvent();
  const tier = await makeTier(event.id, { name: "VIP" });
  const hold = await placeHold({
    tierId: tier.id,
    quantity,
    buyerName: "Ada Obi",
    buyerEmail: "ada@example.com",
    ipHash: ipHash("10.0.0.1"),
  });
  if (!hold.ok) throw new Error(hold.reason);
  await confirmOrder(hold.reference);
  const rows = await db.select().from(tickets).where(eq(tickets.eventId, event.id));
  return { event, ticketId: rows[0].id };
}

function scan(
  event: { id: string; organizerId: string },
  token: string,
  now: Date = NOW,
) {
  return checkIn({ token, eventId: event.id, organizerId: event.organizerId, now });
}

async function checkedInAt(ticketId: string) {
  const [ticket] = await db.select().from(tickets).where(eq(tickets.id, ticketId));
  return ticket.checkedInAt;
}

beforeEach(resetDb);

describe("qrToken", () => {
  it("is the ticket id, the 30 s window and a truncated HMAC of both", () => {
    const window = NOW.getTime() / WINDOW_MS;
    const signature = createHmac("sha256", "s3cret")
      .update(`ticket-1.${window}`)
      .digest("base64url")
      .slice(0, 22);

    expect(qrToken("ticket-1", later(WINDOW_MS - 1), "s3cret")).toBe(
      `ticket-1.${window}.${signature}`,
    );
  });

  it("changes with the window and signs with QR_SECRET by default", () => {
    expect(qrToken("ticket-1", later(WINDOW_MS))).not.toBe(qrToken("ticket-1", NOW));
    expect(qrToken("ticket-1", NOW)).toBe(qrToken("ticket-1", NOW, "test-qr-secret"));
  });
});

describe("checkIn", () => {
  it("admits a ticket and says whose it is", async () => {
    const { event, ticketId } = await sell();

    expect(await scan(event, qrToken(ticketId, NOW))).toEqual({
      result: "valid",
      ticket: { tierName: "VIP", buyerName: "Ada Obi" },
      undo: { ticketId, checkedInAt: NOW },
    });
    expect(await checkedInAt(ticketId)).toEqual(NOW);
  });

  it.each([
    ["current", 0, "valid"],
    ["previous", 2 * WINDOW_MS - 1, "valid"],
    ["two windows later", 2 * WINDOW_MS, "invalid"],
    ["before the token's window", -1, "invalid"],
  ])("scanned in the %s window → $2", async (_label, offset, result) => {
    const { event, ticketId } = await sell();

    expect(await scan(event, qrToken(ticketId, NOW), later(offset))).toMatchObject({ result });
  });

  it.each([
    ["a tampered signature", (t: string) => t.slice(0, -1) + (t.endsWith("A") ? "B" : "A")],
    ["a short signature", (t: string) => t.slice(0, -1)],
    ["a long signature", (t: string) => `${t}A`],
    ["a non-ASCII signature", (t: string) => t.slice(0, -1) + "é"],
    ["a moved window", (t: string) => t.replace(/\.(\d+)\./, (_, w) => `.${Number(w) - 1}.`)],
    ["a non-integer window", (t: string) => t.replace(/\.(\d+)\./, ".$1e0.")],
    ["too few parts", (t: string) => t.slice(0, t.lastIndexOf("."))],
    ["too many parts", (t: string) => `${t}.x`],
    ["nothing", () => ""],
  ])("rejects %s as invalid", async (_label, spoil) => {
    const { event, ticketId } = await sell();

    expect(await scan(event, spoil(qrToken(ticketId, NOW)))).toEqual({ result: "invalid" });
    expect(await checkedInAt(ticketId)).toBeNull();
  });

  it("rejects a token signed with another secret", async () => {
    const { event, ticketId } = await sell();

    expect(await scan(event, qrToken(ticketId, NOW, "other"))).toEqual({ result: "invalid" });
  });

  it.each([NOBODY, "not-a-uuid"])("rejects a signed token for ticket %s", async (ticketId) => {
    const event = await makeEvent();

    expect(await scan(event, qrToken(ticketId, NOW))).toEqual({ result: "invalid" });
  });

  it("answers already_used with the first timestamp on a second scan", async () => {
    const { event, ticketId } = await sell();
    await scan(event, qrToken(ticketId, NOW));

    expect(await scan(event, qrToken(ticketId, later(5000)), later(5000))).toEqual({
      result: "already_used",
      checkedInAt: NOW,
    });
    expect(await checkedInAt(ticketId)).toEqual(NOW);
  });

  it.each([1, 2, 3, 4, 5])("lets exactly one of two concurrent scans in (run %i)", async () => {
    const { event, ticketId } = await sell();
    const token = qrToken(ticketId, NOW);

    const results = await Promise.all([scan(event, token), scan(event, token)]);

    expect(results.map((r) => r.result).sort()).toEqual(["already_used", "valid"]);
  });

  it("answers wrong_event for a ticket to another event, without using it", async () => {
    const { ticketId } = await sell();
    const other = await makeEvent();

    expect(await scan(other, qrToken(ticketId, NOW))).toEqual({ result: "wrong_event" });
    expect(await checkedInAt(ticketId)).toBeNull();
  });

  it("names the right event when it is another of the organizer's own", async () => {
    const { event, ticketId } = await sell();
    const sibling = await makeEvent({ title: "Second Night", organizerId: event.organizerId });

    expect(await scan(sibling, qrToken(ticketId, NOW))).toEqual({
      result: "wrong_event",
      eventTitle: "Test Event",
    });
  });

  it("answers forbidden to an organizer who does not own the event", async () => {
    const { event, ticketId } = await sell();
    const { organizerId } = await makeEvent();

    for (const token of [qrToken(ticketId, NOW), "garbage"]) {
      expect(await scan({ id: event.id, organizerId }, token)).toEqual({ result: "forbidden" });
    }
    expect(await checkedInAt(ticketId)).toBeNull();
  });

  it.each([
    [{ id: NOBODY, organizerId: NOBODY }],
    [{ id: "nope", organizerId: "nope" }],
  ])("answers forbidden for the unknown event %j", async (event) => {
    expect(await scan(event, "garbage")).toEqual({ result: "forbidden" });
  });
});

describe("checkInStats", () => {
  it("counts the event's tickets and how many are in", async () => {
    const { event, ticketId } = await sell(3);
    await sell(2);
    await scan(event, qrToken(ticketId, NOW));

    expect(await checkInStats(event.id)).toEqual({ checkedIn: 1, sold: 3 });
  });

  it("is zero for an event with no tickets", async () => {
    expect(await checkInStats((await makeEvent()).id)).toEqual({ checkedIn: 0, sold: 0 });
    expect(await checkInStats("nope")).toEqual({ checkedIn: 0, sold: 0 });
  });
});

describe("undoCheckIn", () => {
  async function admitted() {
    const { event, ticketId } = await sell();
    await scan(event, qrToken(ticketId, NOW));
    const undo = (now: Date = later(5_000), at: Date = NOW, organizerId = event.organizerId) =>
      undoCheckIn({ ticketId, eventId: event.id, organizerId, checkedInAt: at, now });
    return { event, ticketId, undo };
  }

  it("reopens the ticket within 30 seconds", async () => {
    const { ticketId, undo } = await admitted();

    expect(await undo()).toBe("undone");
    expect(await checkedInAt(ticketId)).toBeNull();
  });

  it("is too late after 30 seconds, and leaves the ticket in", async () => {
    const { ticketId, undo } = await admitted();

    expect(await undo(later(30_001))).toBe("too_late");
    expect(await checkedInAt(ticketId)).toEqual(NOW);
  });

  it("never reopens a ticket someone admitted again since", async () => {
    const { event, ticketId, undo } = await admitted();
    expect(await undo()).toBe("undone");
    // The guest is scanned in again a moment later; the stale undo names the first admission.
    await scan(event, qrToken(ticketId, later(6_000)), later(6_000));

    expect(await undo(later(7_000))).toBe("not_found");
    expect(await checkedInAt(ticketId)).toEqual(later(6_000));
  });

  it("lets only one of two undos at once through", async () => {
    const { undo } = await admitted();

    const results = await Promise.all([undo(), undo()]);

    expect(results.toSorted()).toEqual(["not_found", "undone"]);
  });

  it("is not found for another organizer, or a ticket of another event", async () => {
    const { event, ticketId, undo } = await admitted();
    const stranger = await makeEvent();
    const sibling = await makeEvent({ organizerId: event.organizerId });

    expect(await undo(later(5_000), NOW, stranger.organizerId)).toBe("not_found");
    expect(
      await undoCheckIn({
        ticketId,
        eventId: sibling.id,
        organizerId: event.organizerId,
        checkedInAt: NOW,
        now: later(5_000),
      }),
    ).toBe("not_found");
    expect(await checkedInAt(ticketId)).toEqual(NOW);
  });
});
