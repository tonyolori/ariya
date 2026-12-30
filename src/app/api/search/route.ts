import { z } from "zod";

import { ipHash } from "@/lib/hash";
import { clientIp } from "@/lib/request";
import { sanitizeFilters, type SearchFilters } from "@/server/search/filters";
import type { Viewer } from "@/server/search/retrieve";
import { searchEvents } from "@/server/search/search";

const MAX_TEXT_LENGTH = 200;

const bodySchema = z.object({
  query: z
    .string()
    .max(MAX_TEXT_LENGTH)
    .refine((query) => query.trim() && !query.includes("\u0000")),
  filters: z.record(z.string(), z.unknown()).optional(),
});

const isoDate = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

/** Client filters are untrusted: JSON has no dates, and the free text is paid to embed. */
function clientFilters(raw: Record<string, unknown>, now: Date): SearchFilters {
  const filters = sanitizeFilters(
    {
      ...raw,
      dateFrom: isoDate.safeParse(raw.dateFrom).data,
      dateTo: isoDate.safeParse(raw.dateTo).data,
    },
    now,
  );
  return { ...filters, freeText: filters.freeText.slice(0, MAX_TEXT_LENGTH) };
}

/** Everyone is anonymous until there is a session to read a sandbox from. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function viewerFromRequest(_req: Request): Viewer {
  return { sandboxId: null };
}

export async function POST(req: Request): Promise<Response> {
  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "invalid_request" }, { status: 400 });
  const { query, filters } = body.data;
  const now = new Date();

  const result = await searchEvents({
    query,
    ipHash: ipHash(clientIp(req)),
    viewer: viewerFromRequest(req),
    now,
    skipLLM: filters && { filters: clientFilters(filters, now) },
  });
  return Response.json(result);
}
