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

/**
 * The same answer from the raw environment, for chrome that renders on every page, the
 * prerendered ones included: reading `env` there would make one bad variable fail the build.
 */
export function paymentTestModeFromProcess(raw: NodeJS.ProcessEnv = process.env): boolean {
  // Anything but Paystack is the fake, or a configuration that cannot take a payment at all.
  if (raw.PAYMENT_PROVIDER?.trim() !== "paystack") return true;
  return raw.PAYSTACK_SECRET_KEY?.trim().startsWith("sk_test_") ?? false;
}
