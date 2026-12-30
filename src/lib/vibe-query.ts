import { labelFor } from "@/lib/category-ink";

/** Words that name no vibe: articles, joiners and the generic nouns of event titles. */
const PLAIN = new Set([
  "a", "an", "and", "at", "by", "for", "from", "in", "of", "on", "or", "the", "to", "with",
  "day", "edition", "evening", "event", "events", "lagos", "live", "night", "nights", "session",
  "sessions", "show", "special", "big", "vol", "part",
]);
const MIN_LENGTH = 4;

/**
 * What a visitor might type to find this event: its most telling title word, its category and
 * its area ("acoustic music in Lekki"). Never the title itself, so the search is shown to work.
 */
export function vibeQuery({ title, category, area }: { title: string; category: string; area: string }): string {
  const kind = labelFor(category).toLowerCase();
  const skip = new Set([...PLAIN, kind, ...area.toLowerCase().split(/\s+/)]);
  const words = title
    .toLowerCase()
    .replace(/['’]s?\b/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= MIN_LENGTH && !skip.has(word) && !/^\d+$/.test(word));
  // The longest word, the earlier one on a tie.
  const telling = words.reduce<string | undefined>(
    (best, word) => (!best || word.length > best.length ? word : best),
    undefined,
  );
  return [telling, kind, "in", area].filter(Boolean).join(" ");
}
