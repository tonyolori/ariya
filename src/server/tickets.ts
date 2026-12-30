import { eq } from "drizzle-orm";

import { randomKey } from "@/lib/hash";
import type { Tx } from "@/server/db/client";
import { orders, tickets } from "@/server/db/schema";

/** Creates one ticket per seat in the order and returns their view keys, sorted. */
export async function issueTickets(tx: Tx, orderId: string): Promise<string[]> {
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId));
  if (!order) throw new Error(`issueTickets: no order ${orderId}`);
  const rows = Array.from({ length: order.quantity }, () => ({
    orderId,
    eventId: order.eventId,
    tierId: order.tierId,
    viewKey: randomKey(),
  }));
  await tx.insert(tickets).values(rows);
  return rows.map((row) => row.viewKey).sort();
}
