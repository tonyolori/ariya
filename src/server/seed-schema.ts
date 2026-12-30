// The shape of seed/events.json, shared by the loader, the generator and the data test.
import { z } from "zod";

import { slugify } from "@/lib/slug";
import { eventFields, text } from "@/server/events";

const unique = <T>(items: T[], key: (item: T) => string) =>
  new Set(items.map(key)).size === items.length;

const SeedTier = z
  .object({
    name: text(1, 50),
    priceKobo: z.int().min(0).max(5_000_000),
    capacity: z.int().min(1).max(5000),
    baselineSold: z.int().min(0),
  })
  .refine((tier) => tier.baselineSold <= tier.capacity, {
    path: ["baselineSold"],
    message: "must not exceed capacity",
  });

export const SeedEvent = z.object({
  ...eventFields,
  organizer: text(1, 100),
  /**
   * Days ahead as authored against a Wednesday, so it also fixes the weekday:
   * (Wednesday + dayOffset) mod 7, where 4 is a Sunday. The loader keeps that weekday
   * whatever day it runs on, moving the date by a few days if it has to.
   */
  dayOffset: z.int().min(1).max(56),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  durationHours: z.number().positive().max(24),
  cover: z.null(),
  tiers: z
    .array(SeedTier)
    .min(1)
    .max(3)
    .refine((tiers) => unique(tiers, (tier) => tier.name), "tier names must differ"),
});

export type SeedEvent = z.infer<typeof SeedEvent>;

export const SeedFile = z
  .array(SeedEvent)
  .min(1)
  // The slug is what makes loading the file twice safe.
  .refine((events) => unique(events, (event) => slugify(event.title)), "titles must differ");
