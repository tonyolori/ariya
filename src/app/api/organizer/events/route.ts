import type { NextRequest } from "next/server";

import { vibeQuery } from "@/lib/vibe-query";
import { LimitError } from "@/server/errors";
import { EventInput, publishEvent } from "@/server/events";
import { createSandboxEvent, getSession } from "@/server/sandbox";

const asDate = (value: unknown) => (typeof value === "string" ? new Date(value) : value);

/** "Publish event" on the new-event form: creates the event in the visitor's sandbox, published. */
export async function POST(req: NextRequest): Promise<Response> {
  const session = getSession(req.cookies);
  if (!session) return Response.json({ error: "no_session" }, { status: 401 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid", fields: [] }, { status: 400 });
  }
  const raw = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const input = { ...raw, startsAt: asDate(raw.startsAt), endsAt: asDate(raw.endsAt) };
  // Checked before the allowance is counted, so a typo costs nothing.
  const parsed = EventInput.safeParse(input);
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join(".")))];
    return Response.json({ error: "invalid", fields }, { status: 400 });
  }

  let created;
  try {
    created = await createSandboxEvent({ sandboxId: session.sandboxId }, parsed.data);
  } catch (error) {
    if (!(error instanceof LimitError)) throw error;
    return Response.json({ error: "limit" }, { status: 429 });
  }
  await publishEvent(created.id);

  const { title, category, area } = parsed.data;
  return Response.json(
    { id: created.id, slug: created.slug, searchQuery: vibeQuery({ title, category, area }) },
    { status: 201 },
  );
}
