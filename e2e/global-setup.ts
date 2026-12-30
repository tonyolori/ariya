import { execFileSync } from "node:child_process";
import { Client } from "pg";

import { ADMIN_DATABASE_URL, E2E_DATABASE, E2E_ENV } from "./env";

const run = (command: string, args: string[]) =>
  execFileSync(command, args, { stdio: "inherit", env: { ...process.env, ...E2E_ENV } });

async function query<T>(url: string, fn: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/**
 * A fresh, seeded ariya_e2e for every run: created if missing, migrated, emptied and seeded.
 * Emptying clears rate_counters too, so reruns within the hour never hit the demo's
 * per-address limit, and old sandboxes never pile up.
 */
export default async function globalSetup(): Promise<void> {
  await query(ADMIN_DATABASE_URL, async (client) => {
    const { rowCount } = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [
      E2E_DATABASE,
    ]);
    if (!rowCount) await client.query(`CREATE DATABASE ${E2E_DATABASE}`);
  });

  run("npx", ["drizzle-kit", "migrate"]);

  await query(E2E_ENV.DATABASE_URL, async (client) => {
    const { rows } = await client.query<{ name: string }>(
      "SELECT quote_ident(tablename) AS name FROM pg_tables WHERE schemaname = 'public'",
    );
    if (rows.length) {
      await client.query(`TRUNCATE ${rows.map((row) => row.name).join(", ")} CASCADE`);
    }
  });

  run("npx", ["tsx", "scripts/seed.ts"]);
}
