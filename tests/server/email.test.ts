import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ipHash } from "@/lib/hash";
import { db } from "@/server/db/client";
import { orders, rateCounters, sandboxes } from "@/server/db/schema";
import { fakeEmail, sendTicketEmail, TICKET_SENDER } from "@/server/email";
import { placeHold } from "@/server/inventory";
import { confirmOrder } from "@/server/payments/confirm";
import { fakePayments } from "@/server/payments/provider";

import { makeEvent, makeTier, resetDb } from "../helpers/db";

const NOW = new Date("2029-06-01T12:30:00Z");
const BUYER_IP = ipHash("10.0.0.1");

function input(overrides: Partial<Parameters<typeof sendTicketEmail>[0]> = {}) {
  return {
    to: "ada@example.com",
    buyerName: "Ada Obi",
    eventTitle: "Lagos Jazz Night",
    startsAt: new Date("2030-01-04T19:00:00+01:00"),
    ticketUrls: ["http://localhost:3000/tickets/abc"],
    ipHash: BUYER_IP,
    ...overrides,
  };
}

async function hold({
  quantity = 1,
  priceKobo = 750_000,
  sandboxId = null as string | null,
  isSeed = false,
} = {}) {
  const event = await makeEvent({ title: "Lagos Jazz Night", sandboxId, isSeed });
  const tier = await makeTier(event.id, { priceKobo });
  const result = await placeHold({
    tierId: tier.id,
    quantity,
    buyerName: "Ada Obi",
    buyerEmail: "ada@example.com",
    ipHash: BUYER_IP,
  });
  if (!result.ok) throw new Error(result.reason);
  return result;
}

async function orderFor(reference: string) {
  const [order] = await db.select().from(orders).where(eq(orders.paymentReference, reference));
  return order;
}

async function countFor(key: string) {
  const rows = await db.select().from(rateCounters).where(eq(rateCounters.key, key));
  return rows.reduce((total, row) => total + row.count, 0);
}

beforeEach(async () => {
  await resetDb();
  fakePayments.reset();
  fakeEmail.reset();
  // Fixed mid-hour, so a rate window cannot roll over during a test.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("sendTicketEmail", () => {
  it("sends the event, its Lagos time and every ticket link", async () => {
    const urls = ["http://localhost:3000/tickets/a", "http://localhost:3000/tickets/b"];

    expect(await sendTicketEmail(input({ ticketUrls: urls }))).toBe("sent");

    expect(fakeEmail.sent).toHaveLength(1);
    const [mail] = fakeEmail.sent;
    expect(mail.to).toBe("ada@example.com");
    expect(mail.subject).toBe("Your tickets for Lagos Jazz Night");
    for (const body of [mail.html, mail.text]) {
      expect(body).toContain("Ada Obi");
      expect(body).toContain("Lagos Jazz Night");
      expect(body).toContain("Friday, 4 January 2030 at 19:00");
      for (const url of urls) expect(body).toContain(url);
    }
    expect(mail.html).toContain(`href="${urls[0]}"`);
    expect(TICKET_SENDER).toBe("Ariya <tickets@ariya.tonyolori.com>");
  });

  it("buyer name is HTML-escaped and truncated to 80", async () => {
    // 80 code points end on the emoji, which is two UTF-16 units.
    const kept = `<b a="1">&'${"x".repeat(68)}🎉`;
    expect(Array.from(kept)).toHaveLength(80);

    await sendTicketEmail(input({ buyerName: `  ${kept}CUT  ` }));

    const [mail] = fakeEmail.sent;
    expect(mail.html).toContain(`&lt;b a=&quot;1&quot;&gt;&amp;&#39;${"x".repeat(68)}🎉`);
    expect(mail.html).not.toContain("<b a");
    expect(mail.text).toContain(kept);
    expect(mail.html + mail.text).not.toContain("CUT");
  });

  it("escapes the event title and keeps it and the name on one line", async () => {
    await sendTicketEmail(
      input({ buyerName: "Ada\r\n\r\nPay here", eventTitle: "<script>x</script>\nNight" }),
    );

    const [mail] = fakeEmail.sent;
    expect(mail.html).toContain("&lt;script&gt;x&lt;/script&gt; Night");
    expect(mail.html).not.toContain("<script>");
    expect(mail.subject).toBe("Your tickets for <script>x</script> Night");
    expect(mail.text).toContain("Ada Pay here");
  });

  it("strips invisible format characters from the name, keeping emoji joiners", async () => {
    const coder = "\u{1F469}\u{1F3FE}\u200D\u{1F4BB}";
    await sendTicketEmail(
      input({ buyerName: `Ada\u202E\u2066 Obi\u200B\uFEFF\u00AD ${coder}` }),
    );

    const [mail] = fakeEmail.sent;
    expect(mail.text).toContain(`Hi Ada Obi ${coder},`);
    expect(mail.html + mail.text).not.toMatch(/[\u202E\u2066\u200B\uFEFF\u00AD]/u);
  });

  it("a per-IP refusal does not spend the global cap", async () => {
    for (let i = 0; i < 3; i++) expect(await sendTicketEmail(input())).toBe("sent");

    expect(await sendTicketEmail(input())).toBe("skipped_limit");

    expect(fakeEmail.sent).toHaveLength(3);
    expect(await countFor(`email:ip:${BUYER_IP}`)).toBe(4);
    expect(await countFor("email:daily")).toBe(3);
    expect(await sendTicketEmail(input({ ipHash: ipHash("10.0.0.2") }))).toBe("sent");
  });

  it("is skipped_limit once the global daily cap is used up", async () => {
    await db.insert(rateCounters).values({
      key: "email:daily",
      windowStart: new Date("2029-06-01T00:00:00Z"),
      count: 80,
    });

    expect(await sendTicketEmail(input())).toBe("skipped_limit");
    expect(fakeEmail.sent).toEqual([]);
  });
});

describe("confirmOrder email", () => {
  it("emails the buyer the ticket links on the first transition to paid", async () => {
    const { reference } = await hold({ quantity: 2 });

    const result = await confirmOrder(reference);

    if (result.status !== "paid") throw new Error(result.status);
    expect(result.email).toBe("sent");
    expect(fakeEmail.sent).toHaveLength(1);
    expect(fakeEmail.sent[0].to).toBe("ada@example.com");
    for (const key of result.ticketViewKeys) {
      expect(fakeEmail.sent[0].text).toContain(`http://localhost:3000/tickets/${key}`);
    }
    expect((await orderFor(reference)).emailStatus).toBe("sent");
  });

  it("says a sample event's ticket is kept for 24 hours, and only there", async () => {
    const seed = await hold({ isSeed: true });
    await confirmOrder(seed.reference);
    const own = await hold();
    await confirmOrder(own.reference);

    const [seedMail, ownMail] = fakeEmail.sent;
    for (const body of [seedMail.html, seedMail.text]) {
      expect(body).toContain("Demo ticket: kept for 24 hours");
    }
    expect(ownMail.text).not.toContain("24 hours");
  });

  it("emails a free order", async () => {
    const { reference } = await hold({ priceKobo: 0 });

    expect(await confirmOrder(reference, undefined, { skipVerify: true })).toMatchObject({
      email: "sent",
    });
    expect(fakeEmail.sent).toHaveLength(1);
  });

  it("never emails for a demo sandbox event, nor counts it against a limit", async () => {
    const [sandbox] = await db
      .insert(sandboxes)
      .values({ ipHash: BUYER_IP, expiresAt: new Date("2029-06-02T12:30:00Z") })
      .returning();
    const demo = await hold({ sandboxId: sandbox.id });

    expect(await confirmOrder(demo.reference)).toMatchObject({
      status: "paid",
      email: "skipped_demo",
    });

    expect(fakeEmail.sent).toEqual([]);
    expect(await orderFor(demo.reference)).toMatchObject({
      status: "paid",
      emailStatus: "skipped_demo",
    });
    expect(await countFor(`email:ip:${BUYER_IP}`)).toBe(0);
    expect(await countFor("email:daily")).toBe(0);

    // The same buyer's order on a public event is emailed as usual.
    expect(await confirmOrder((await hold()).reference)).toMatchObject({ email: "sent" });
    expect(fakeEmail.sent).toHaveLength(1);
    expect(await countFor("email:daily")).toBe(1);
  });

  it("4th email in an hour is skipped_limit, purchase still paid", async () => {
    const results = [];
    let last = "";
    for (let i = 0; i < 4; i++) {
      last = (await hold()).reference;
      results.push(await confirmOrder(last));
    }

    expect(results).toMatchObject([
      { status: "paid", email: "sent" },
      { status: "paid", email: "sent" },
      { status: "paid", email: "sent" },
      { status: "paid", email: "skipped_limit" },
    ]);
    expect(fakeEmail.sent).toHaveLength(3);
    expect(await orderFor(last)).toMatchObject({ status: "paid", emailStatus: "skipped_limit" });
  });

  it("idempotent confirm does not email twice", async () => {
    const { reference } = await hold();

    const together = await Promise.all([confirmOrder(reference), confirmOrder(reference)]);
    const again = await confirmOrder(reference);

    expect(fakeEmail.sent).toHaveLength(1);
    expect(together.filter((result) => "email" in result)).toHaveLength(1);
    expect(again).toEqual({ status: "paid", ticketViewKeys: expect.any(Array) });
    expect((await orderFor(reference)).emailStatus).toBe("sent");
  });

  it("provider failure → 'failed', order still paid", async () => {
    fakeEmail.failWith(new Error("down"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { reference } = await hold();

    expect(await confirmOrder(reference)).toMatchObject({ status: "paid", email: "failed" });

    expect(await orderFor(reference)).toMatchObject({ status: "paid", emailStatus: "failed" });
    expect(log).toHaveBeenCalledWith(expect.stringContaining("email"), expect.any(Error));
  });

  it("does not email an order that was not paid", async () => {
    const { reference } = await hold();
    fakePayments.setVerifyResult(reference, { status: "failed", amountKobo: 750_000 });

    expect(await confirmOrder(reference)).toEqual({ status: "failed" });

    expect(fakeEmail.sent).toEqual([]);
    expect((await orderFor(reference)).emailStatus).toBeNull();
  });

  it("does not email a paid_unfulfilled order", async () => {
    const event = await makeEvent();
    const tier = await makeTier(event.id, { capacity: 1 });
    const buy = (buyer: string) =>
      placeHold({
        tierId: tier.id,
        quantity: 1,
        buyerName: "Ada Obi",
        buyerEmail: "ada@example.com",
        ipHash: ipHash(buyer),
      });
    const late = await buy("10.0.0.1");
    if (!late.ok) throw new Error(late.reason);
    vi.setSystemTime(new Date(late.expiresAt.getTime() + 1));
    await buy("10.0.0.2");

    expect(await confirmOrder(late.reference)).toEqual({ status: "paid_unfulfilled" });
    expect(fakeEmail.sent).toEqual([]);
  });
});
