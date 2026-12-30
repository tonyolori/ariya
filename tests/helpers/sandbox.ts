import { db } from "@/server/db/client";
import { organizers, sandboxes } from "@/server/db/schema";
import { SESSION_COOKIE, signSession } from "@/server/sandbox";

/** A live sandbox with its demo organizer, and the cookie header that signs a visitor into it. */
export async function makeSandbox() {
  const expiresAt = new Date(Date.now() + 3_600_000);
  const [sandbox] = await db.insert(sandboxes).values({ ipHash: "x", expiresAt }).returning();
  const [organizer] = await db
    .insert(organizers)
    .values({ name: "Demo", isDemo: true, sandboxId: sandbox.id })
    .returning();
  const cookie = `${SESSION_COOKIE}=${signSession(sandbox.id, organizer.id, expiresAt)}`;
  return { sandboxId: sandbox.id, organizerId: organizer.id, cookie };
}
