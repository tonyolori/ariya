import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/demo/route";
import { LIMITS } from "@/lib/constants";
import { ipHash } from "@/lib/hash";
import { db } from "@/server/db/client";
import { sandboxes } from "@/server/db/schema";
import { hit } from "@/server/ratelimit";
import { readSession } from "@/server/sandbox";
import { makeEvent, makeTier, resetDb } from "../helpers/db";

const post = (cookie?: string) =>
  POST(
    new NextRequest("http://localhost:3000/api/demo", {
      method: "POST",
      headers: { "x-forwarded-for": "203.0.113.7", ...(cookie && { cookie }) },
    }),
  );

beforeEach(async () => {
  await resetDb();
  for (const category of ["music", "tech"]) {
    const event = await makeEvent({ category, isSeed: true });
    await makeTier(event.id);
  }
});
afterEach(() => vi.useRealTimers());

describe("POST /api/demo", () => {
  it("creates a sandbox, sets the session cookie and redirects to the organizer", async () => {
    const res = await post();

    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("http://localhost:3000/organizer");
    const [sandbox] = await db.select().from(sandboxes);
    expect(sandbox.ipHash).toBe(ipHash("203.0.113.7"));
    const cookie = res.cookies.get("ariya_demo")!;
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
    // APP_URL is http here; a secure cookie would be dropped.
    expect(cookie.secure).toBeFalsy();
    expect(cookie.maxAge).toBeGreaterThan(86_400 - 60);
    expect(cookie.maxAge).toBeLessThanOrEqual(86_400);
    expect(readSession(cookie.value)).toMatchObject({ sandboxId: sandbox.id });
  });

  it("reuses a valid session instead of creating another", async () => {
    const { value } = (await post()).cookies.get("ariya_demo")!;

    const res = await post(`ariya_demo=${value}`);

    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("http://localhost:3000/organizer");
    expect(res.cookies.get("ariya_demo")).toBeUndefined();
    expect(await db.select().from(sandboxes)).toHaveLength(1);
  });

  it("replaces a tampered session", async () => {
    const res = await post("ariya_demo=forged.cookie");

    expect(res.cookies.get("ariya_demo")).toBeDefined();
    expect(await db.select().from(sandboxes)).toHaveLength(1);
  });

  it("sends the fourth attempt in an hour to the limit message", async () => {
    // Only the clock, so the four requests cannot straddle two rate-limit windows.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2029-12-01T10:00:00Z") });
    for (let i = 0; i < 3; i++) await post();

    const res = await post();

    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("http://localhost:3000/demo?limited=1");
    expect(res.cookies.get("ariya_demo")).toBeUndefined();
    expect(await db.select().from(sandboxes)).toHaveLength(3);
  });

  it("sends a visitor to a message, not an error page, when the demo cannot be made", async () => {
    await resetDb(); // no seed events to copy
    vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await post();

    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("http://localhost:3000/demo?limited=failed");
    expect(res.cookies.get("ariya_demo")).toBeUndefined();
    expect(await db.select().from(sandboxes)).toEqual([]);
  });

  it("sends a visitor to the day's limit message once the site has made its demos", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2029-12-01T10:00:00Z") });
    for (let i = 0; i < LIMITS.sandboxCreationsPerDay; i++) {
      await hit("demo:daily", LIMITS.sandboxCreationsPerDay, 86_400);
    }

    const res = await post();

    expect(res.headers.get("location")).toBe("http://localhost:3000/demo?limited=today");
    expect(await db.select().from(sandboxes)).toEqual([]);
  });
});
