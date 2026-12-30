import { z } from "zod";

const secret = z.string().min(1);
const cap = (fallback: number) => z.coerce.number().int().nonnegative().default(fallback);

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
    SEARCH_DAILY_CAP: cap(800),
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
