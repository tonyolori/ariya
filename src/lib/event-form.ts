/** The new-event form as typed: every field a string, prices in naira. */
export type EventForm = {
  title: string;
  category: string;
  description: string;
  /** Comma-separated. */
  tags: string;
  /** YYYY-MM-DD, Lagos. */
  date: string;
  /** HH:MM, Lagos. */
  startTime: string;
  endTime: string;
  venue: string;
  area: string;
  tiers: TierForm[];
};

export type TierForm = {
  /** Stable across removals, so a row's errors and focus stay with it. */
  key?: string;
  /** Set when editing a tier that already exists. */
  id?: string;
  name: string;
  price: string;
  capacity: string;
};

/** What POST /api/organizer/events takes: EventInput with ISO dates. Null where unreadable. */
export type EventPayload = {
  title: string;
  category: string;
  description: string;
  tags: string[];
  startsAt: string | null;
  endsAt: string | null;
  venue: string;
  area: string;
  tiers: { id?: string; name: string; priceKobo: number | null; capacity: number | null }[];
};

export const MAX_TIERS = 5;
export const MAX_TAGS = 8;
const DAY_MS = 24 * 60 * 60 * 1000;

let tierKeys = 0;
export const emptyTier = (): TierForm => ({ key: `tier-${++tierKeys}`, name: "", price: "", capacity: "" });

/** The limits EventInput enforces, said up front in the form's hints. */
export const FORM_LIMITS = {
  titleMin: 3,
  titleMax: 100,
  descriptionMin: 20,
  descriptionMax: 2000,
  priceMaxNaira: 100_000,
  capacityMax: 5000,
} as const;

export const emptyEventForm = (): EventForm => ({
  title: "",
  category: "",
  description: "",
  tags: "",
  date: "",
  startTime: "",
  endTime: "",
  venue: "",
  area: "",
  tiers: [emptyTier()],
});

/** The instant of a Lagos wall-clock time. Lagos is UTC+1 all year. */
function lagosInstant(date: string, time: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const instant = new Date(`${date}T${time}:00+01:00`);
  return Number.isNaN(instant.getTime()) ? null : instant;
}

function kobo(naira: string): number | null {
  const text = naira.replaceAll(",", "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  return Math.round(Number(text) * 100);
}

function whole(count: string): number | null {
  const text = count.replaceAll(",", "").trim();
  return /^\d+$/.test(text) ? Number(text) : null;
}

export function toEventPayload(form: EventForm): EventPayload {
  const startsAt = lagosInstant(form.date, form.startTime);
  let endsAt = lagosInstant(form.date, form.endTime);
  // An end at or before the start is after midnight.
  if (startsAt && endsAt && endsAt <= startsAt) endsAt = new Date(endsAt.getTime() + DAY_MS);
  const tags = [
    ...new Set(
      form.tags
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
    ),
  ];
  return {
    title: form.title,
    category: form.category,
    description: form.description,
    tags,
    startsAt: startsAt?.toISOString() ?? null,
    endsAt: startsAt && endsAt ? endsAt.toISOString() : null,
    venue: form.venue,
    area: form.area,
    tiers: form.tiers.map((tier) => ({
      ...(tier.id && { id: tier.id }),
      name: tier.name,
      priceKobo: kobo(tier.price),
      capacity: whole(tier.capacity),
    })),
  };
}

const MESSAGES: Record<string, string> = {
  title: "Give it a title of 3 to 100 characters.",
  category: "Pick a category.",
  description: "Describe it in 20 to 2,000 characters, so search knows what it's like.",
  tags: `Use up to ${MAX_TAGS} tags, each under 30 characters.`,
  startsAt: "Pick a date and start time in the future.",
  endsAt: "Pick an end time.",
  venue: "Name the venue.",
  area: "Pick an area.",
  tiers: "Add at least one ticket.",
  name: "Name this ticket.",
  priceKobo: "Enter a price from ₦0 to ₦100,000.",
  capacity: "Enter how many tickets, from 1 to 5,000.",
};

/** The form's line for a field EventInput rejected, by its path ("tiers.0.priceKobo"). */
export function fieldMessage(path: string): string {
  const parts = path.split(".");
  const key = parts[0] === "tiers" && parts.length === 3 ? parts[2] : parts[0];
  return MESSAGES[key] ?? "Check this field.";
}

const lagosParts = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Lagos",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function lagosDateTime(date: Date): { date: string; time: string } {
  const part = Object.fromEntries(lagosParts.formatToParts(date).map(({ type, value }) => [type, value]));
  return { date: `${part.year}-${part.month}-${part.day}`, time: `${part.hour}:${part.minute}` };
}

const naira = (kobo: number) => (kobo % 100 === 0 ? String(kobo / 100) : (kobo / 100).toFixed(2));

/** An existing event as the form shows it, for editing. */
export function formFromEvent(event: {
  title: string;
  category: string;
  description: string;
  tags: string[];
  startsAt: Date;
  endsAt: Date;
  venue: string;
  area: string;
  tiers: { id: string; name: string; priceKobo: number; capacity: number }[];
}): EventForm {
  const start = lagosDateTime(event.startsAt);
  return {
    title: event.title,
    category: event.category,
    description: event.description,
    tags: event.tags.join(", "),
    date: start.date,
    startTime: start.time,
    endTime: lagosDateTime(event.endsAt).time,
    venue: event.venue,
    area: event.area,
    tiers: event.tiers.map((tier) => ({
      key: `tier-${tier.id}`,
      id: tier.id,
      name: tier.name,
      price: naira(tier.priceKobo),
      capacity: String(tier.capacity),
    })),
  };
}

/** The form field a server error path answers for, so editing that field clears it. */
export const FIELD_PATHS: Partial<Record<keyof EventForm, string>> = {
  title: "title",
  category: "category",
  description: "description",
  tags: "tags",
  date: "startsAt",
  startTime: "startsAt",
  endTime: "endsAt",
  venue: "venue",
  area: "area",
};

/** Errors once `field` has changed: its own go, and "tags.2" goes with "tags". */
export function withoutFieldErrors(errors: string[], path: string): string[] {
  return errors.filter((error) => error !== path && !error.startsWith(`${path}.`));
}

/**
 * Errors once ticket `index` is removed: its own go, and later tickets' errors move up a row
 * with them, so no error lands on the wrong ticket.
 */
export function errorsAfterRemovingTier(errors: string[], index: number): string[] {
  return errors.flatMap((error) => {
    const match = /^tiers\.(\d+)\.(.+)$/.exec(error);
    if (!match) return [error];
    const at = Number(match[1]);
    if (at === index) return [];
    return [at > index ? `tiers.${at - 1}.${match[2]}` : error];
  });
}
