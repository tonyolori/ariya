import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

// Read straight from process.env: the pool connects on first query, so importing
// this module (as `next build` does) needs no environment.
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
// Without a listener, an idle connection dropped by the server crashes the process.
pool.on("error", (error) => console.error("Postgres pool error", error));

export const db = drizzle(pool, { schema });

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type TxConfig = Parameters<typeof db.transaction>[1];

export function withTransaction<T>(fn: (tx: Tx) => Promise<T>, config?: TxConfig): Promise<T> {
  return db.transaction(fn, config);
}
