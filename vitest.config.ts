import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // DB tests share one database, so files run one at a time.
    fileParallelism: false,
    // Set here, over any shell value, so tests can never truncate a real database.
    env: {
      DATABASE_URL: "postgres://ariya:ariya@localhost:5432/ariya_test",
      IP_HASH_SECRET: "test-ip-hash-secret",
      QR_SECRET: "test-qr-secret",
      SESSION_SECRET: "test-session-secret",
      CRON_SECRET: "test-cron-secret",
      LLM_PROVIDER: "fake",
      PAYMENT_PROVIDER: "fake",
      EMAIL_PROVIDER: "fake",
      APP_URL: "http://localhost:3000",
    },
  },
});
