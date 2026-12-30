import { describe, expect, it } from "vitest";

import { paymentTestMode, TEST_CARD } from "@/server/payments/test-mode";

describe("paymentTestMode", () => {
  it.each([
    [{ PAYMENT_PROVIDER: "fake" }, true],
    [{ PAYMENT_PROVIDER: "paystack", PAYSTACK_SECRET_KEY: "sk_test_abc" }, true],
    [{ PAYMENT_PROVIDER: "paystack", PAYSTACK_SECRET_KEY: "sk_live_abc" }, false],
    [{ PAYMENT_PROVIDER: "paystack" }, false],
  ] as const)("%j -> %s", (config, expected) => {
    expect(paymentTestMode(config)).toBe(expected);
  });

  it("reads the environment by default", () => {
    // vitest.config.ts sets PAYMENT_PROVIDER=fake.
    expect(paymentTestMode()).toBe(true);
  });
});

describe("TEST_CARD", () => {
  it("is Paystack's reusable success card", () => {
    expect(TEST_CARD).toEqual({ number: "4084 0840 8408 4081", expiry: "Any future date", cvv: "408" });
  });
});
