import { z } from "zod";

const secret = z.string().min(1);
const cap = (fallback: number) => z.coerce.number().int().nonnegative().default(fallback);

/** The HMAC keys: short ones are guessable, so production refuses them. */
const HMAC_SECRETS = ["IP_HASH_SECRET", "QR_SECRET", "SESSION_SECRET", "CRON_SECRET"] as const;
const MIN_PRODUCTION_SECRET_LENGTH = 32;

const schema = z
  .object({
    DATABASE_URL: secret,
    IP_HASH_SECRET: secret,
    QR_SECRET: secret,
    SESSION_SECRET: secret,
    CRON_SECRET: secret,
    LLM_PROVIDER: z.enum(["gemini", "fake"]),
    GEMINI_API_KEY: secret.optional(),
    PAYMENT_PROVIDER: z.enum(["paystack", "fake"]),
    PAYSTACK_SECRET_KEY: secret.optional(),
    EMAIL_PROVIDER: z.enum(["resend", "fake"]),
    RESEND_API_KEY: secret.optional(),
    PAYSTACK_ALLOW_LIVE: z.string().optional(),
    // Model calls, not searches: one smart search is up to three. Set it from the provider's
    // current free-tier allowance.
    LLM_DAILY_CAP: cap(200),
    EMAIL_DAILY_CAP: cap(80),
    APP_URL: z.url({ protocol: /^https?$/ }),
    VERCEL_ENV: z.string().optional(),
  })
  .superRefine((value, ctx) => {
    const providers = [
      ["LLM_PROVIDER", "gemini", "GEMINI_API_KEY"],
      ["PAYMENT_PROVIDER", "paystack", "PAYSTACK_SECRET_KEY"],
      ["EMAIL_PROVIDER", "resend", "RESEND_API_KEY"],
    ] as const;

    for (const [provider, real, key] of providers) {
      if (value[provider] === real && !value[key]) {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: `required when ${provider}=${real}`,
        });
      }
      if (value[provider] === "fake" && value.VERCEL_ENV === "production") {
        ctx.addIssue({
          code: "custom",
          path: [provider],
          message: "fake providers are not allowed in production",
        });
      }
    }

    // A live key would charge real cards; it takes a deliberate second variable.
    const key = value.PAYSTACK_SECRET_KEY;
    if (key && !key.startsWith("sk_test_") && value.PAYSTACK_ALLOW_LIVE !== "1") {
      ctx.addIssue({
        code: "custom",
        path: ["PAYSTACK_SECRET_KEY"],
        message: "must be a test key (sk_test_...) unless PAYSTACK_ALLOW_LIVE=1",
      });
    }

    if (value.VERCEL_ENV === "production") {
      for (const name of HMAC_SECRETS) {
        if (value[name].length < MIN_PRODUCTION_SECRET_LENGTH) {
          ctx.addIssue({
            code: "custom",
            path: [name],
            message: `must be at least ${MIN_PRODUCTION_SECRET_LENGTH} characters in production`,
          });
        }
      }
    }
  });

export type Env = z.infer<typeof schema>;

export function parseEnv(raw: Record<string, string | undefined>): Env {
  // An empty or blank variable (`KEY=`) counts as unset, so defaults and required checks apply.
  const present = Object.fromEntries(Object.entries(raw).filter(([, value]) => value?.trim()));
  const result = schema.safeParse(present);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
    throw new Error(`Invalid environment: ${issues.join("; ")}`);
  }
  return result.data;
}

let cached: Env | undefined;
const load = () => (cached ??= parseEnv(process.env));

/** Parsed on first access, so importing this module never throws. */
export const env: Env = new Proxy({} as Env, {
  get: (_target, property) => load()[property as keyof Env],
  has: (_target, property) => property in load(),
  ownKeys: () => Reflect.ownKeys(load()),
  getOwnPropertyDescriptor: (_target, property) =>
    Reflect.getOwnPropertyDescriptor(load(), property),
});
