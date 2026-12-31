import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";

import { POST } from "@/app/api/search/route";
import { LIMITS } from "@/lib/constants";
import { ipHash } from "@/lib/hash";
import { hit } from "@/server/ratelimit";
import { db } from "@/server/db/client";
import { organizers, sandboxes, searchLogs } from "@/server/db/schema";
import { fakeLLM } from "@/server/llm/fake";
import { SESSION_COOKIE, signSession } from "@/server/sandbox";
import { makeEvent, makeTier, resetDb } from "../helpers/db";

const post = (body: unknown, cookie?: string) =>
  POST(
    new NextRequest("http://localhost:3000/api/search", {
      method: "POST",
      headers: { "x-forwarded-for": "203.0.113.7", ...(cookie && { cookie }) },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

beforeEach(async () => {
  await resetDb();
  fakeLLM.reset();
});

describe("POST /api/search", () => {
  it("answers 429 past the per-address limit on all searches", async () => {
    const key = `search:all:${ipHash("203.0.113.7")}`;
    for (let i = 0; i < LIMITS.allSearchesPerHourPerIp; i++) {
      await hit(key, LIMITS.allSearchesPerHourPerIp, 3600);
    }

    const res = await post({ query: "jazz" });

    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "too_many_searches" });
  });

  it("returns results with dates as ISO strings and logs the hashed IP", async () => {
    const event = await makeEvent({ title: "Jazz night" });
    await makeTier(event.id);

    const res = await post({ query: "jazz" });

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      path: "smart",
      hits: [{ id: event.id, startsAt: "2030-01-04T18:00:00.000Z" }],
    });
    const [log] = await db.select().from(searchLogs);
    expect(log.ipHash).toBe(ipHash("203.0.113.7"));
  });

  it("shows a sandbox's events only to the visitor holding its cookie", async () => {
    const expiresAt = new Date(Date.now() + 3_600_000);
    const [sandbox] = await db.insert(sandboxes).values({ ipHash: "x", expiresAt }).returning();
    const [organizer] = await db
      .insert(organizers)
      .values({ name: "Demo", isDemo: true, sandboxId: sandbox.id })
      .returning();
    const copy = await makeEvent({
      title: "Jazz night",
      sandboxId: sandbox.id,
      organizerId: organizer.id,
    });
    await makeTier(copy.id);
    const cookie = `${SESSION_COOKIE}=${signSession(sandbox.id, organizer.id, expiresAt)}`;
    const hits = async (value?: string) => (await (await post({ query: "jazz" }, value)).json()).hits;

    // The owner goes first, so a shared cache entry would show up in the later searches.
    expect(await hits(cookie)).toMatchObject([{ id: copy.id, ownedBySandbox: true }]);
    expect(await hits()).toEqual([]);
    expect(await hits(`${cookie}x`)).toEqual([]);
  });

  it("sanitises client filters, reading dates from ISO strings", async () => {
    const res = await post({
      query: "jazz",
      filters: {
        dateFrom: new Date(Date.now() + 86_400_000).toISOString(),
        dateTo: "next week",
        areas: ["Lekki", "Mars"],
        freeText: "z".repeat(500),
      },
    });

    const { filters } = await res.json();
    expect(fakeLLM.calls).toBe(0);
    expect(filters.dateFrom).toEqual(expect.any(String));
    expect(filters.dateTo).toBeUndefined();
    expect(filters.areas).toEqual(["Lekki"]);
    expect(filters.freeText).toHaveLength(200);
  });

  it.each([
    "not json",
    {},
    { query: "" },
    { query: "   " },
    { query: "a".repeat(201) },
    { query: "a\u0000b" },
    { query: 5 },
    { query: "jazz", filters: "Lekki" },
    { query: "jazz", filters: [] },
  ])("answers 400 to %j", async (body) => {
    expect((await post(body)).status).toBe(400);
  });
});
