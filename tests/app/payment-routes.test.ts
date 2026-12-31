import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as checkout } from "@/app/api/checkout/route";
import { POST as webhook } from "@/app/api/paystack/webhook/route";
import { GET as callback } from "@/app/checkout/callback/route";
import { ipHash } from "@/lib/hash";
import { clientIp, ipBucket } from "@/lib/request";
import { db } from "@/server/db/client";
import { orders, tickets } from "@/server/db/schema";
import { availableFor } from "@/server/inventory";
import { confirmOrder } from "@/server/payments/confirm";
import { fakePayments, getPaymentProvider } from "@/server/payments/provider";

import { makeEvent, makeTier, resetDb } from "../helpers/db";
import { makeSandbox } from "../helpers/sandbox";

// Real by default; a test can override one call.
vi.mock("@/server/payments/confirm", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/payments/confirm")>();
  return { ...actual, confirmOrder: vi.fn(actual.confirmOrder) };
});

const APP = "http://localhost:3000";

async function newTier(priceKobo = 750_000, capacity = 10) {
  const event = await makeEvent();
  return makeTier(event.id, { priceKobo, capacity });
}

function post(body: string, headers: Record<string, string> = {}) {
  return new NextRequest(`${APP}/api`, { method: "POST", body, headers });
}

function buy(tierId: string, overrides: Record<string, unknown> = {}, cookie?: string) {
  return checkout(
    post(
      JSON.stringify({
        tierId,
        quantity: 2,
        buyerName: "Ada Obi",
        buyerEmail: "ada@example.com",
        ...overrides,
      }),
      { "x-forwarded-for": "203.0.113.7, 10.0.0.1", ...(cookie && { cookie }) },
    ),
  );
}

async function onlyOrder() {
  const rows = await db.select().from(orders);
  expect(rows).toHaveLength(1);
  return rows[0];
}

function charge(reference: string, signature = "fake", event = "charge.success") {
  return webhook(
    post(JSON.stringify({ event, data: { reference } }), { "x-paystack-signature": signature }),
  );
}

const visit = (query: string) => callback(new Request(`${APP}/checkout/callback${query}`));

beforeEach(async () => {
  await resetDb();
  fakePayments.reset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("clientIp", () => {
  it.each([
    [{ "x-forwarded-for": " 203.0.113.7 , 10.0.0.1", "x-real-ip": "10.0.0.2" }, "203.0.113.7"],
    [{ "x-real-ip": "10.0.0.2" }, "10.0.0.2"],
    [{ "x-forwarded-for": "" }, "0.0.0.0"],
    [{}, "0.0.0.0"],
    [{ "x-forwarded-for": "2001:db8:abcd:12:1:2:3:4" }, "2001:db8:abcd:12::/64"],
    [{ "x-real-ip": "2001:DB8::1" }, "2001:db8:0:0::/64"],
  ] as [Record<string, string>, string][])("reads %j as %s", (headers, ip) => {
    expect(clientIp(new Request(APP, { headers }))).toBe(ip);
  });
});

describe("ipBucket", () => {
  it("counts every address in one IPv6 /64 as one visitor", () => {
    const a = ipBucket("2001:db8:abcd:12:aaaa:bbbb:cccc:dddd");
    expect(ipBucket("2001:db8:abcd:12::1")).toBe(a);
    expect(ipBucket("2001:0db8:abcd:0012:0:0:0:9")).toBe(a);
    expect(ipBucket("2001:db8:abcd:13::1")).not.toBe(a);
  });

  it("keeps IPv4 as it is and unwraps IPv4-mapped IPv6", () => {
    expect(ipBucket("203.0.113.7")).toBe("203.0.113.7");
    expect(ipBucket("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(ipBucket("::ffff:cb00:7107")).toBe("203.0.113.7");
  });

  it("handles brackets, zone ids, :: at either end and junk", () => {
    expect(ipBucket("[fe80::1%eth0]")).toBe("fe80:0:0:0::/64");
    expect(ipBucket("::1")).toBe("0:0:0:0::/64");
    expect(ipBucket("2001:db8::")).toBe("2001:db8:0:0::/64");
    expect(ipBucket("not-an-ip")).toBe("not-an-ip");
  });
});

describe("POST /api/checkout", () => {
  it("holds the tickets and sends the buyer to the provider", async () => {
    const tier = await newTier();
    const initialize = vi.spyOn(getPaymentProvider(), "initialize");

    const response = await buy(tier.id);

    const order = await onlyOrder();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      redirectUrl: `${APP}/checkout/callback?reference=${order.paymentReference}`,
    });
    expect(order).toMatchObject({ status: "pending", ipHash: ipHash("203.0.113.7") });
    expect(initialize).toHaveBeenCalledExactlyOnceWith({
      reference: order.paymentReference,
      amountKobo: 1_500_000,
      email: "ada@example.com",
      callbackUrl: `${APP}/checkout/callback`,
    });
  });

  it("confirms a free order straight away, without the provider", async () => {
    const tier = await newTier(0);
    const provider = getPaymentProvider();
    const initialize = vi.spyOn(provider, "initialize");
    const verify = vi.spyOn(provider, "verify");

    const response = await buy(tier.id);

    const order = await onlyOrder();
    expect(await response.json()).toEqual({ redirectUrl: `/orders/${order.paymentReference}` });
    expect(order.status).toBe("paid");
    expect(await db.select().from(tickets)).toHaveLength(2);
    expect(initialize).not.toHaveBeenCalled();
    expect(verify).not.toHaveBeenCalled();
  });

  it.each([
    ["invalid JSON", "{"],
    ["a non-object", "null"],
    ["missing fields", "{}"],
    ["a quantity that is not a number", '{"tierId":"a","quantity":"2","buyerName":"A","buyerEmail":"a@b.co"}'],
  ])("answers 400 to %s", async (_label, body) => {
    expect((await checkout(post(body))).status).toBe(400);
  });

  it("answers 409 with the reason for a business failure", async () => {
    const tier = await newTier(750_000, 1);

    const response = await buy(tier.id);

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ reason: "not_enough" });
  });

  it("answers 502 when the provider cannot start the payment", async () => {
    const tier = await newTier();
    vi.spyOn(getPaymentProvider(), "initialize").mockRejectedValue(new Error("down"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    expect((await buy(tier.id)).status).toBe(502);
  });

  it("releases the hold when the provider cannot start the payment", async () => {
    const tier = await newTier(750_000, 2);
    vi.spyOn(getPaymentProvider(), "initialize").mockRejectedValueOnce(new Error("down"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    await buy(tier.id);

    expect((await onlyOrder()).status).toBe("failed");
    expect(await availableFor(tier.id)).toBe(2);
    expect((await buy(tier.id)).status).toBe(200);
  });

  it.each([
    [{ status: "paid_unfulfilled" }, 409, { reason: "sold_out" }],
    [{ status: "failed" }, 500, { error: "checkout_failed" }],
    [{ status: "pending" }, 500, { error: "checkout_failed" }],
  ] as const)("does not report a free order as bought when it is %j", async (result, code, body) => {
    vi.mocked(confirmOrder).mockResolvedValueOnce(result);

    const response = await buy((await newTier(0)).id);

    expect(response.status).toBe(code);
    expect(await response.json()).toEqual(body);
  });

  it("answers 500 when confirming a free order throws", async () => {
    vi.mocked(confirmOrder).mockRejectedValueOnce(new Error("down"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await buy((await newTier(0)).id);

    expect(response.status).toBe(500);
    expect(log).toHaveBeenCalled();
  });
});

describe("POST /api/checkout visibility", () => {
  async function sandboxTier() {
    const sandbox = await makeSandbox();
    const event = await makeEvent({ sandboxId: sandbox.sandboxId, organizerId: sandbox.organizerId });
    return { ...sandbox, tier: await makeTier(event.id) };
  }

  it("sells a public seed tier to anyone", async () => {
    const tier = await makeTier((await makeEvent({ isSeed: true })).id);

    expect((await buy(tier.id)).status).toBe(200);
  });

  it("sells a sandbox tier to the visitor who owns the sandbox", async () => {
    const { tier, cookie } = await sandboxTier();

    expect((await buy(tier.id, {}, cookie)).status).toBe(200);
  });

  it("refuses a sandbox tier to a visitor with no cookie, holding nothing", async () => {
    const { tier } = await sandboxTier();

    const response = await buy(tier.id);

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ reason: "event_unavailable" });
    expect(await db.select().from(orders)).toEqual([]);
  });

  it("refuses another sandbox's tier", async () => {
    const { tier } = await sandboxTier();
    const other = await makeSandbox();

    expect((await buy(tier.id, {}, other.cookie)).status).toBe(404);
    expect(await db.select().from(orders)).toEqual([]);
  });

  it("refuses a tier that does not exist", async () => {
    expect((await buy("00000000-0000-4000-8000-000000000000")).status).toBe(404);
    expect((await buy("not-a-uuid")).status).toBe(404);
  });
});

describe("POST /api/paystack/webhook", () => {
  it("rejects a bad signature without confirming", async () => {
    await buy((await newTier()).id);
    const order = await onlyOrder();

    expect((await charge(order.paymentReference, "forged")).status).toBe(401);
    expect((await onlyOrder()).status).toBe("pending");
  });

  it("confirms on charge.success, once however often it is delivered", async () => {
    await buy((await newTier()).id);
    const { paymentReference } = await onlyOrder();

    const [hook, redirect] = await Promise.all([
      charge(paymentReference),
      visit(`?reference=${paymentReference}`),
    ]);

    expect(hook.status).toBe(200);
    expect(redirect.status).toBe(303);
    expect((await charge(paymentReference)).status).toBe(200);
    expect((await onlyOrder()).status).toBe("paid");
    expect(await db.select().from(tickets)).toHaveLength(2);
  });

  it("ignores other events and unreadable bodies", async () => {
    await buy((await newTier()).id);
    const { paymentReference } = await onlyOrder();

    expect((await charge(paymentReference, "fake", "charge.failed")).status).toBe(200);
    expect((await webhook(post("nope", { "x-paystack-signature": "fake" }))).status).toBe(200);
    expect((await onlyOrder()).status).toBe("pending");
  });

  it.each(["failed", "pending"] as const)("answers 200 to a %s payment", async (status) => {
    await buy((await newTier()).id);
    const { paymentReference } = await onlyOrder();
    fakePayments.setVerifyResult(paymentReference, { status, amountKobo: 1_500_000 });

    expect((await charge(paymentReference)).status).toBe(200);
    expect((await onlyOrder()).status).toBe(status);
  });

  it("answers 200 when the order cannot be fulfilled", async () => {
    const tier = await newTier(750_000, 2);
    await buy(tier.id);
    const { paymentReference } = await onlyOrder();
    await db.update(orders).set({ expiresAt: new Date(0) });
    await buy(tier.id);

    expect((await charge(paymentReference)).status).toBe(200);
    expect(fakePayments.refunds).toEqual([paymentReference]);
  });

  it("answers 200 to an unknown reference", async () => {
    expect((await charge("ariya-000000000000000000000000")).status).toBe(200);
  });

  it("answers 500 when confirmation throws, and a retry succeeds", async () => {
    await buy((await newTier()).id);
    const { paymentReference } = await onlyOrder();
    vi.spyOn(getPaymentProvider(), "verify").mockRejectedValueOnce(new Error("down"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    expect((await charge(paymentReference)).status).toBe(500);
    expect(log).toHaveBeenCalledWith(expect.stringContaining(paymentReference), expect.any(Error));
    expect((await charge(paymentReference)).status).toBe(200);
    expect((await onlyOrder()).status).toBe("paid");
  });
});

describe("GET /checkout/callback", () => {
  it("confirms and redirects to the order page", async () => {
    await buy((await newTier()).id);
    const { paymentReference } = await onlyOrder();

    const response = await visit(`?reference=${paymentReference}`);

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`${APP}/orders/${paymentReference}`);
    expect(
      (await db.select().from(orders).where(eq(orders.paymentReference, paymentReference)))[0]
        .status,
    ).toBe("paid");
  });

  it("still redirects to the order page when confirmation throws", async () => {
    await buy((await newTier()).id);
    const { paymentReference } = await onlyOrder();
    vi.spyOn(getPaymentProvider(), "verify").mockRejectedValue(new Error("down"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await visit(`?reference=${paymentReference}`);

    expect(response.headers.get("location")).toBe(`${APP}/orders/${paymentReference}`);
  });

  it("keeps an odd reference inside the order path", async () => {
    const response = await visit("?reference=../../evil");

    expect(response.headers.get("location")).toBe(`${APP}/orders/..%2F..%2Fevil`);
  });

  it("goes home without a reference", async () => {
    expect((await visit("")).headers.get("location")).toBe(`${APP}/`);
  });
});
