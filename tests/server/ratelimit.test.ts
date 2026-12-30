import { beforeEach, describe, expect, it } from "vitest";

import { db } from "@/server/db/client";
import { rateCounters } from "@/server/db/schema";
import { hit } from "@/server/ratelimit";
import { resetDb } from "../helpers/db";

const NOW = new Date("2030-01-01T12:10:00Z");
const HOUR = 3600;

beforeEach(resetDb);

describe("hit", () => {
  it("rate limiter allows 20 then blocks", async () => {
    for (let i = 1; i <= 20; i++) {
      expect(await hit("k", 20, HOUR, NOW)).toEqual({ allowed: true, remaining: 20 - i });
    }
    expect(await hit("k", 20, HOUR, NOW)).toEqual({ allowed: false, remaining: 0 });
  });

  it("resets next window, on aligned boundaries", async () => {
    await hit("k", 1, HOUR, NOW);
    const lastInstant = new Date("2030-01-01T12:59:59.999Z");
    expect((await hit("k", 1, HOUR, lastInstant)).allowed).toBe(false);
    expect((await hit("k", 1, HOUR, new Date("2030-01-01T13:00:00Z"))).allowed).toBe(true);

    const rows = await db.select().from(rateCounters).orderBy(rateCounters.windowStart);
    expect(rows.map((row) => [row.windowStart.toISOString(), row.count])).toEqual([
      ["2030-01-01T12:00:00.000Z", 2],
      ["2030-01-01T13:00:00.000Z", 1],
    ]);
  });

  it("counts keys separately", async () => {
    await hit("a", 1, HOUR, NOW);
    expect((await hit("b", 1, HOUR, NOW)).allowed).toBe(true);
  });

  it("allows nothing when the limit is 0", async () => {
    expect((await hit("k", 0, HOUR, NOW)).allowed).toBe(false);
  });

  it("lets exactly the limit through under concurrency", async () => {
    const results = await Promise.all(Array.from({ length: 15 }, () => hit("k", 5, HOUR, NOW)));
    expect(results.filter((result) => result.allowed)).toHaveLength(5);
  });
});
