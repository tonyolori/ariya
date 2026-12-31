import type { NextRequest } from "next/server";

import { LimitError } from "@/server/errors";
import { EventInput } from "@/server/events";
import { getSession, updateSandboxEvent } from "@/server/sandbox";

const asDate = (value: unknown) => (typeof value === "string" ? new Date(value) : value);

/** "Save changes" on the edit form: the visitor's own event, checked as a new one is. */
export async function PUT(req: NextRequest, ctx: RouteContext<"/api/organizer/events/[id]">): Promise<Response> {
  const session = getSession(req.cookies);
  if (!session) return Response.json({ error: "no_session" }, { status: 401 });
  const { id } = await ctx.params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid", fields: [] }, { status: 400 });
  }
  const raw = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const parsed = EventInput.safeParse({ ...raw, startsAt: asDate(raw.startsAt), endsAt: asDate(raw.endsAt) });
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join(".")))];
    return Response.json({ error: "invalid", fields }, { status: 400 });
  }

  try {
    const outcome = await updateSandboxEvent(session, id, parsed.data);
    if (!outcome) return Response.json({ error: "not_found" }, { status: 404 });
    if (!outcome.ok) {
      return Response.json({ error: "invalid", fields: outcome.fields, messages: outcome.messages }, { status: 400 });
    }
    return Response.json({ id }, { status: 200 });
  } catch (error) {
    if (!(error instanceof LimitError)) throw error;
    return Response.json({ error: "limit" }, { status: 429 });
  }
}
