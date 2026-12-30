import { createHmac, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";

import { env } from "@/lib/env";
import { db } from "@/server/db/client";
import { orders, ticketTiers } from "@/server/db/schema";

export type PaymentStatus = "success" | "failed" | "pending";

export type Verification = { status: PaymentStatus; amountKobo: number };

export type InitializeInput = {
  reference: string;
  amountKobo: number;
  email: string;
  callbackUrl: string;
};

export interface PaymentProvider {
  initialize(input: InitializeInput): Promise<{ authorizationUrl: string }>;
  verify(reference: string): Promise<Verification>;
  refund(reference: string): Promise<void>;
  verifyWebhook(rawBody: string, signature: string | null): boolean;
}

const PAYSTACK_URL = "https://api.paystack.co";
/** Paystack statuses that will not turn into a success. Any other is still in flight. */
const PAYSTACK_FAILED = ["failed", "abandoned", "reversed"];

async function paystackRequest<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${PAYSTACK_URL}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const payload = (await response.json().catch(() => null)) as {
    status?: boolean;
    message?: string;
    data?: T;
  } | null;
  if (!response.ok || !payload?.status) {
    throw new Error(
      `Paystack ${path} failed (${response.status}): ${payload?.message ?? "no message"}`,
    );
  }
  return payload.data as T;
}

const paystackProvider: PaymentProvider = {
  async initialize({ reference, amountKobo, email, callbackUrl }) {
    const data = await paystackRequest<{ authorization_url: string }>("/transaction/initialize", {
      email,
      amount: amountKobo,
      reference,
      callback_url: callbackUrl,
    });
    return { authorizationUrl: data.authorization_url };
  },

  async verify(reference) {
    const data = await paystackRequest<{ status: string; amount: number }>(
      `/transaction/verify/${encodeURIComponent(reference)}`,
    );
    let status: PaymentStatus = "pending";
    if (data.status === "success") status = "success";
    else if (PAYSTACK_FAILED.includes(data.status)) status = "failed";
    return { status, amountKobo: data.amount };
  },

  async refund(reference) {
    await paystackRequest("/refund", { transaction: reference });
  },

  verifyWebhook(rawBody, signature) {
    const key = env.PAYSTACK_SECRET_KEY;
    if (!key || !signature) return false;
    const expected = Buffer.from(createHmac("sha512", key).update(rawBody).digest("hex"));
    const given = Buffer.from(signature);
    return given.length === expected.length && timingSafeEqual(given, expected);
  },
};

const verifyResults = new Map<string, Verification>();

/** Test controls for the fake provider. */
export const fakePayments = {
  refunds: [] as string[],
  setVerifyResult(reference: string, result: Verification): void {
    verifyResults.set(reference, result);
  },
  reset(): void {
    verifyResults.clear();
    this.refunds.length = 0;
  },
};

/** Stands in for Paystack locally and in tests; env.ts rejects it in production. */
const fakeProvider: PaymentProvider = {
  async initialize({ reference, callbackUrl }) {
    const url = new URL(callbackUrl);
    url.searchParams.set("reference", reference);
    return { authorizationUrl: url.toString() };
  },

  /** Unless a test says otherwise, every known order was paid in full. */
  async verify(reference) {
    const set = verifyResults.get(reference);
    if (set) return set;
    const [order] = await db
      .select({ quantity: orders.quantity, priceKobo: ticketTiers.priceKobo })
      .from(orders)
      .innerJoin(ticketTiers, eq(ticketTiers.id, orders.tierId))
      .where(eq(orders.paymentReference, reference));
    if (!order) return { status: "failed", amountKobo: 0 };
    return { status: "success", amountKobo: order.priceKobo * order.quantity };
  },

  async refund(reference) {
    fakePayments.refunds.push(reference);
  },

  verifyWebhook(_rawBody, signature) {
    return signature === "fake";
  },
};

export function getPaymentProvider(): PaymentProvider {
  return env.PAYMENT_PROVIDER === "paystack" ? paystackProvider : fakeProvider;
}
