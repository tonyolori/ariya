import { defineConfig, devices } from "@playwright/test";

import { E2E_ENV, E2E_PORT, E2E_URL } from "./e2e/env";

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  // One test against one database: nothing to run in parallel.
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: E2E_URL,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      // On the project, not the top level, so it starts after globalSetup has seeded the
      // database. A production build, on its own port, never a server already running.
      webServer: {
        command: `npx next build && npx next start --port ${E2E_PORT}`,
        url: E2E_URL,
        env: E2E_ENV,
        reuseExistingServer: false,
        timeout: 300_000,
        stdout: "ignore",
        stderr: "pipe",
      },
    },
  ],
});
