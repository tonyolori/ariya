import { beforeEach, describe, expect, it } from "vitest";

import { POST } from "@/app/api/search/route";
import { ipHash } from "@/lib/hash";
import { db } from "@/server/db/client";
import { searchLogs } from "@/server/db/schema";
import { fakeLLM } from "@/server/llm/fake";
import { makeEvent, makeTier, resetDb } from "../helpers/db";

const post = (body: unknown) =>
  POST(
    new Request("http://localhost:3000/api/search", {
      method: "POST",
      headers: { "x-forwarded-for": "203.0.113.7" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

beforeEach(async () => {
  await resetDb();
  fakeLLM.reset();
});

describe("POST /api/search", () => {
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
