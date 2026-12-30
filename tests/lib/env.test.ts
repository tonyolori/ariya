import { afterEach, describe, expect, it, vi } from "vitest";
import { env, parseEnv } from "@/lib/env";

const valid = {
  DATABASE_URL: "postgres://ariya:ariya@localhost:5432/ariya_test",
  IP_HASH_SECRET: "ip-secret",
  QR_SECRET: "qr-secret",
  SESSION_SECRET: "session-secret",
  CRON_SECRET: "cron-secret",
  LLM_PROVIDER: "gemini",
  GEMINI_API_KEY: "gemini-key",
  PAYMENT_PROVIDER: "paystack",
  PAYSTACK_SECRET_KEY: "sk_test_dummy",
  EMAIL_PROVIDER: "resend",
  RESEND_API_KEY: "re_dummy",
  APP_URL: "http://localhost:3000",
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("parseEnv", () => {
  it("rejects fake providers in production", () => {
    expect(() =>
      parseEnv({ ...valid, VERCEL_ENV: "production", LLM_PROVIDER: "fake" }),
    ).toThrow(/LLM_PROVIDER/);
    expect(() =>
      parseEnv({ ...valid, VERCEL_ENV: "production", PAYMENT_PROVIDER: "fake" }),
    ).toThrow(/PAYMENT_PROVIDER/);
    expect(() =>
      parseEnv({ ...valid, VERCEL_ENV: "production", EMAIL_PROVIDER: "fake" }),
    ).toThrow(/EMAIL_PROVIDER/);
  });

  it("allows fake providers without keys outside production", () => {
    const parsed = parseEnv({
      ...valid,
      VERCEL_ENV: "preview",
      LLM_PROVIDER: "fake",
      PAYMENT_PROVIDER: "fake",
      EMAIL_PROVIDER: "fake",
      GEMINI_API_KEY: undefined,
      PAYSTACK_SECRET_KEY: undefined,
      RESEND_API_KEY: undefined,
    });
    expect(parsed.LLM_PROVIDER).toBe("fake");
  });

  it("requires GEMINI_API_KEY when LLM_PROVIDER=gemini", () => {
    expect(() => parseEnv({ ...valid, GEMINI_API_KEY: undefined })).toThrow(
      /GEMINI_API_KEY/,
    );
  });

  it("requires the payment and email keys for real providers", () => {
    expect(() => parseEnv({ ...valid, PAYSTACK_SECRET_KEY: "" })).toThrow(
      /PAYSTACK_SECRET_KEY/,
    );
    expect(() => parseEnv({ ...valid, RESEND_API_KEY: undefined })).toThrow(
      /RESEND_API_KEY/,
    );
  });

  it("defaults caps", () => {
    const parsed = parseEnv(valid);
    expect(parsed.SEARCH_DAILY_CAP).toBe(800);
    expect(parsed.EMAIL_DAILY_CAP).toBe(80);
  });

  it("reads caps from strings", () => {
    const parsed = parseEnv({ ...valid, SEARCH_DAILY_CAP: "5", EMAIL_DAILY_CAP: "" });
    expect(parsed.SEARCH_DAILY_CAP).toBe(5);
    expect(parsed.EMAIL_DAILY_CAP).toBe(80);
  });
});

describe("env", () => {
  it("parses process.env on first access, not at import", () => {
    for (const key of Object.keys(valid)) vi.stubEnv(key, "");
    expect(() => env.DATABASE_URL).toThrow(/DATABASE_URL/);

    for (const [key, value] of Object.entries(valid)) vi.stubEnv(key, value);
    expect(env.DATABASE_URL).toBe(valid.DATABASE_URL);
  });
});
