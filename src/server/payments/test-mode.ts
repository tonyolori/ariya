import { env, type Env } from "@/lib/env";

/**
 * Paystack's reusable success card, which needs no PIN or OTP.
 * From https://paystack.com/docs/payments/test-payments (checked 2026-12-30).
 */
export const TEST_CARD = { number: "4084 0840 8408 4081", expiry: "Any future date", cvv: "408" };

type PaymentConfig = Pick<Env, "PAYMENT_PROVIDER"> & Partial<Pick<Env, "PAYSTACK_SECRET_KEY">>;

/** Whether no real money can move, so showing the test card is safe. Reveals nothing of the key. */
export function paymentTestMode(config: PaymentConfig = env): boolean {
  if (config.PAYMENT_PROVIDER === "fake") return true;
  return config.PAYSTACK_SECRET_KEY?.startsWith("sk_test_") ?? false;
}
