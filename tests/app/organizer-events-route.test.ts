import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";

import { PUT } from "@/app/api/organizer/events/[id]/route";
import { POST } from "@/app/api/organizer/events/route";
import { db } from "@/server/db/client";
import { events, ticketTiers } from "@/server/db/schema";
import { fakeLLM } from "@/server/llm/fake";
import { resetDb } from "../helpers/db";
import { makeSandbox } from "../helpers/sandbox";

const post = (body: unknown, cookie?: string) =>
  POST(
    new NextRequest("http://localhost:3000/api/organizer/events", {
      method: "POST",
      headers: { "content-type": "application/json", ...(cookie && { cookie }) },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

const payload = (overrides: Record<string, unknown> = {}) => ({
  title: "Rooftop acoustic night",
  description: "Unplugged sets on a Lekki rooftop as the sun goes down.",
  category: "music",
  area: "Lekki",
  venue: "The Deck",
  tags: ["acoustic"],
  startsAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
  endsAt: new Date(Date.now() + 7 * 86_400_000 + 4 * 3_600_000).toISOString(),
  tiers: [{ name: "Regular", priceKobo: 750_000, capacity: 120 }],
  ...overrides,
});

let sandbox: Awaited<ReturnType<typeof makeSandbox>>;

beforeEach(async () => {
  await resetDb();
  fakeLLM.reset();
  sandbox = await makeSandbox();
});

describe("POST /api/organizer/events", () => {
  it("publishes the event into the visitor's sandbox and says how to search for it", async () => {
    const res = await post(payload(), sandbox.cookie);

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toMatchObject({ searchQuery: "acoustic music in Lekki" });
    const [event] = await db.select().from(events).where(eq(events.id, body.id));
    expect(event).toMatchObject({
      slug: body.slug,
      status: "published",
      sandboxId: sandbox.sandboxId,
      organizerId: sandbox.organizerId,
    });
    expect(event.embedding).not.toBeNull();
    expect(await db.select().from(ticketTiers).where(eq(ticketTiers.eventId, event.id))).toHaveLength(1);
  });

  it("refuses a visitor without a demo session", async () => {
    const res = await post(payload());

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "no_session" });
    expect(await db.select().from(events)).toEqual([]);
  });

  it("names every field EventInput rejects, and creates nothing", async () => {
    const res = await post(
      payload({
        title: "x",
        startsAt: null,
        tiers: [{ name: "", priceKobo: null, capacity: 0 }],
      }),
      sandbox.cookie,
    );

    expect(res.status).toBe(400);
    const { error, fields } = await res.json();
    expect(error).toBe("invalid");
    expect(fields).toEqual(
      expect.arrayContaining(["title", "startsAt", "tiers.0.name", "tiers.0.priceKobo", "tiers.0.capacity"]),
    );
    expect(await db.select().from(events)).toEqual([]);
  });

  it("answers a body that is not JSON as invalid", async () => {
    const res = await post("{not json", sandbox.cookie);

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid", fields: [] });
  });

  it("stops at the sandbox's daily allowance with a limit answer", async () => {
    for (let i = 0; i < 10; i++) expect((await post(payload(), sandbox.cookie)).status).toBe(201);

    const res = await post(payload(), sandbox.cookie);

    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "limit" });
    expect(await db.select().from(events)).toHaveLength(10);
  });
});

describe("PUT /api/organizer/events/[id]", () => {
  const put = (id: string, body: unknown, cookie?: string) =>
    PUT(
      new NextRequest(`http://localhost:3000/api/organizer/events/${id}`, {
        method: "PUT",
        headers: { "content-type": "application/json", ...(cookie && { cookie }) },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ id }) },
    );

  async function created() {
    const { id } = await (await post(payload(), sandbox.cookie)).json();
    const [tier] = await db.select().from(ticketTiers).where(eq(ticketTiers.eventId, id));
    return { id, tier };
  }

  it("saves the visitor's changes", async () => {
    const { id, tier } = await created();

    const res = await put(id, payload({ title: "Rooftop acoustic night II", tiers: [{ ...tier, capacity: 150 }] }), sandbox.cookie);

    expect(res.status).toBe(200);
    const [event] = await db.select().from(events).where(eq(events.id, id));
    expect(event.title).toBe("Rooftop acoustic night II");
  });

  it("returns the server's own words for a ticket rule, by field", async () => {
    const { id, tier } = await created();
    await db.update(ticketTiers).set({ sold: 5 }).where(eq(ticketTiers.id, tier.id));

    const res = await put(id, payload({ tiers: [{ ...tier, capacity: 3 }] }), sandbox.cookie);

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: "invalid",
      fields: ["tiers.0.capacity"],
      messages: { "tiers.0.capacity": "5 of these are sold, so keep at least 5." },
    });
  });

  it("is not found for another sandbox, and refused without a session", async () => {
    const { id, tier } = await created();
    const other = await makeSandbox();

    expect((await put(id, payload({ tiers: [tier] }), other.cookie)).status).toBe(404);
    expect((await put(id, payload({ tiers: [tier] }))).status).toBe(401);
  });
});
