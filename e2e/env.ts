/**
 * The environment of the server the end-to-end test drives: every provider fake, and a database
 * of its own. Vitest truncates ariya_test between tests, so sharing it would let one suite wipe
 * the other's data mid-run.
 */
export const E2E_PORT = 3200;
export const E2E_URL = `http://localhost:${E2E_PORT}`;

const DB_HOST = process.env.E2E_DB_HOST ?? "postgres://ariya:ariya@localhost:5432";
export const E2E_DATABASE = "ariya_e2e";
/** Any existing database on the same server, to connect to while creating the e2e one. */
export const ADMIN_DATABASE_URL = `${DB_HOST}/postgres`;

export const E2E_ENV = {
  DATABASE_URL: `${DB_HOST}/${E2E_DATABASE}`,
  IP_HASH_SECRET: "e2e-ip-hash-secret",
  QR_SECRET: "e2e-qr-secret",
  SESSION_SECRET: "e2e-session-secret",
  CRON_SECRET: "e2e-cron-secret",
  LLM_PROVIDER: "fake",
  PAYMENT_PROVIDER: "fake",
  EMAIL_PROVIDER: "fake",
  APP_URL: E2E_URL,
} as const;
