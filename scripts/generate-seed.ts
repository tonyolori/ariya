// Drafts a seed catalogue with Gemini, offline. Review the draft before it replaces
// seed/events.json. Run: LLM_PROVIDER=gemini npx tsx scripts/generate-seed.ts
import { existsSync, writeFileSync } from "node:fs";
import { z } from "zod";

import { AREAS, CATEGORIES } from "@/lib/constants";
import { slugify } from "@/lib/slug";
import { env } from "@/lib/env";
import { getLLM } from "@/server/llm/provider";
import { SeedEvent, SeedFile } from "@/server/seed-schema";

const OUTPUT = "seed/events.draft.json";
const TOTAL = 150;
const PER_REQUEST = 10;
const TIMEOUT_MS = 60_000;

const SYSTEM = `You write listings for a fictional event-ticketing site in Lagos, Nigeria.
Venue and organiser names are invented: no real brands, venues, artists or ticketing sites.
Each listing has a specific title, and 2 to 4 sentences with concrete details: line-up, food,
dress code, what to expect. Never name a weekday or a month: dates are set later.
Prices are in kobo (100 kobo = 1 naira), from 0 to 5000000, in 1 to 3 tiers.
dayOffset is 1 to 56 days counted from a Wednesday, so 4 is a Sunday and 2 a Friday.
Weekdays and times suit the event: brunch late morning, nightlife
from 22:00, tech meetups early evening. Some events are sold out or nearly sold out.`;

const string = { type: "string" };
const integer = { type: "integer" };
const object = (properties: Record<string, object>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
});
const array = (items: object) => ({ type: "array", items });

const JSON_SCHEMA = object({
  events: array(
    object({
      title: string,
      description: string,
      category: { type: "string", enum: [...CATEGORIES] },
      tags: array(string),
      venue: string,
      area: { type: "string", enum: [...AREAS] },
      organizer: string,
      dayOffset: integer,
      startTime: { type: "string", description: "HH:mm, 24-hour" },
      durationHours: { type: "number" },
      tiers: array(
        object({ name: string, priceKobo: integer, capacity: integer, baselineSold: integer }),
      ),
    }),
  ),
});

/** The model is not asked for `cover`: there are no images. */
const Batch = z.object({
  events: z.array(z.preprocess((event) => ({ ...(event as object), cover: null }), SeedEvent)),
});

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
if (env.LLM_PROVIDER !== "gemini") throw new Error("Set LLM_PROVIDER=gemini to generate events.");

const drafts = new Map<string, SeedEvent>();
for (let request = 0; drafts.size < TOTAL && request < (TOTAL / PER_REQUEST) * 2; request++) {
  const category = CATEGORIES[request % CATEGORIES.length];
  const taken = [...drafts.values()].map((event) => event.title).join("; ");
  const { events } = await getLLM().generateJson({
    system: SYSTEM,
    prompt: `Write ${PER_REQUEST} ${category} events across different areas.
Do not repeat these titles: ${taken || "(none yet)"}`,
    schema: Batch,
    jsonSchema: JSON_SCHEMA,
    timeoutMs: TIMEOUT_MS,
  });
  for (const event of events) drafts.set(slugify(event.title), event);
  console.log(`${drafts.size}/${TOTAL}`);
}

const catalogue = SeedFile.parse([...drafts.values()].slice(0, TOTAL));
writeFileSync(OUTPUT, `${JSON.stringify(catalogue, null, 2)}\n`);
console.log(`Wrote ${catalogue.length} events to ${OUTPUT}.`);
