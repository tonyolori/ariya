import type { NextRequest } from "next/server";
import { z } from "zod";

import { ipHash } from "@/lib/hash";
import { clientIp } from "@/lib/request";
import { LimitError } from "@/server/errors";
import { getViewer } from "@/server/sandbox";
import { sanitizeFilters, type SearchFilters } from "@/server/search/filters";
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

export async function POST(req: NextRequest): Promise<Response> {
  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "invalid_request" }, { status: 400 });
  const { query, filters } = body.data;
  const now = new Date();

  try {
    const result = await searchEvents({
      query,
      ipHash: ipHash(clientIp(req)),
      viewer: getViewer(req.cookies),
      now,
      skipLLM: filters && { filters: clientFilters(filters, now) },
    });
    return Response.json(result);
  } catch (error) {
    if (error instanceof LimitError) {
      return Response.json({ error: "too_many_searches" }, { status: 429 });
    }
    throw error;
  }
}
