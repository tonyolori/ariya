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
    expect(parsed.LLM_DAILY_CAP).toBe(200);
    expect(parsed.EMAIL_DAILY_CAP).toBe(80);
  });

  it("reads caps from strings", () => {
    const parsed = parseEnv({ ...valid, LLM_DAILY_CAP: "5", EMAIL_DAILY_CAP: "" });
    expect(parsed.LLM_DAILY_CAP).toBe(5);
    expect(parsed.EMAIL_DAILY_CAP).toBe(80);
  });

  it("treats a whitespace-only cap as unset", () => {
    const parsed = parseEnv({ ...valid, LLM_DAILY_CAP: "  ", EMAIL_DAILY_CAP: "\t\n" });
    expect(parsed.LLM_DAILY_CAP).toBe(200);
    expect(parsed.EMAIL_DAILY_CAP).toBe(80);
  });

  it("refuses a Paystack key that is not a test key", () => {
    expect(() => parseEnv({ ...valid, PAYSTACK_SECRET_KEY: "sk_live_abc" })).toThrow(
      /PAYSTACK_SECRET_KEY: must be a test key/,
    );
    // Even with the fake provider selected: a live key has no business in this app's config.
    expect(() =>
      parseEnv({ ...valid, PAYMENT_PROVIDER: "fake", PAYSTACK_SECRET_KEY: "sk_live_abc" }),
    ).toThrow(/PAYSTACK_SECRET_KEY/);
  });

  it("accepts a live Paystack key only with PAYSTACK_ALLOW_LIVE=1", () => {
    expect(() =>
      parseEnv({ ...valid, PAYSTACK_SECRET_KEY: "sk_live_abc", PAYSTACK_ALLOW_LIVE: "true" }),
    ).toThrow(/PAYSTACK_SECRET_KEY/);
    const parsed = parseEnv({
      ...valid,
      PAYSTACK_SECRET_KEY: "sk_live_abc",
      PAYSTACK_ALLOW_LIVE: "1",
    });
    expect(parsed.PAYSTACK_SECRET_KEY).toBe("sk_live_abc");
  });

  describe("HMAC secrets in production", () => {
    const long = "x".repeat(32);
    const production = {
      ...valid,
      VERCEL_ENV: "production",
      IP_HASH_SECRET: long,
      QR_SECRET: long,
      SESSION_SECRET: long,
      CRON_SECRET: long,
    };

    it("accepts 32-character secrets", () => {
      expect(parseEnv(production).QR_SECRET).toBe(long);
    });

    it.each(["IP_HASH_SECRET", "QR_SECRET", "SESSION_SECRET", "CRON_SECRET"])(
      "refuses a %s under 32 characters",
      (name) => {
        expect(() => parseEnv({ ...production, [name]: "x".repeat(31) })).toThrow(
          new RegExp(`${name}: must be at least 32 characters in production`),
        );
      },
    );

    it("allows short secrets outside production", () => {
      expect(parseEnv({ ...production, VERCEL_ENV: "preview", QR_SECRET: "short" }).QR_SECRET).toBe(
        "short",
      );
    });
  });

  it("requires an http(s) APP_URL", () => {
    for (const url of ["localhost:3000", "ariya.example.com", "ftp://ariya.example.com"]) {
      expect(() => parseEnv({ ...valid, APP_URL: url })).toThrow(/APP_URL/);
    }
    expect(parseEnv({ ...valid, APP_URL: "https://ariya.example.com" }).APP_URL).toBe(
      "https://ariya.example.com",
    );
  });
});

describe("env", () => {
  it("supports in, Object.keys and spread before any property read", async () => {
    for (const [key, value] of Object.entries(valid)) vi.stubEnv(key, value);
    const freshEnv = async () => {
      vi.resetModules();
      return (await import("@/lib/env")).env;
    };

    expect("APP_URL" in (await freshEnv())).toBe(true);
    expect(Object.keys(await freshEnv())).toContain("DATABASE_URL");
    expect({ ...(await freshEnv()) }).toMatchObject({ APP_URL: valid.APP_URL });
    expect(Object.getOwnPropertyDescriptor(await freshEnv(), "QR_SECRET")?.value).toBe(
      valid.QR_SECRET,
    );
  });

  it("parses process.env on first access, not at import", () => {
    for (const key of Object.keys(valid)) vi.stubEnv(key, "");
    expect(() => env.DATABASE_URL).toThrow(/DATABASE_URL/);

    for (const [key, value] of Object.entries(valid)) vi.stubEnv(key, value);
    expect(env.DATABASE_URL).toBe(valid.DATABASE_URL);
  });
});
