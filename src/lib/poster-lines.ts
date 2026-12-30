/** Words that join a phrase to what follows: a poster line never ends on one. */
const CONNECTORS = new Set([
  "a", "an", "the", "and", "of", "in", "at", "on", "by", "for", "with", "to", "from",
  "under", "over", "into", "near", "till", "until", "after", "before", "&", "+", "-", "–",
]);

/** A short title is set whole; the width axis and a squeeze absorb the length. */
const WHOLE_MAX = 26;
/** A title up to this long is still set whole when neither of its lines runs past LINE_MAX. */
const LONG_WHOLE_MAX = 32;
const LINE_MAX = 17;
/** A longer one keeps its opening words, up to about this many characters. */
const CUT_MAX = 22;

const isConnector = (word: string) => CONNECTORS.has(word.toLowerCase());
const length = (words: string[]) => words.join(" ").length;

function trimConnectors(words: string[]): string[] {
  const kept = [...words];
  while (kept.length > 1 && isConnector(kept.at(-1)!)) kept.pop();
  return kept;
}

/** Two lines balanced by length, with any connector at the break moved down a line. */
function balance(words: string[]): string[] {
  if (words.length === 1) return words;
  const total = length(words);
  let first = 1;
  while (first < words.length - 1 && length(words.slice(0, first + 1)) <= total / 2 + 2) first++;
  while (first > 1 && isConnector(words[first - 1])) first--;
  if (isConnector(words[first - 1])) {
    first++;
    while (first < words.length - 1 && isConnector(words[first - 1])) first++;
  }
  // Only connectors could open the mark, so it is short enough for one line.
  if (first >= words.length) return [words.join(" ")];
  return [words.slice(0, first).join(" "), words.slice(first).join(" ")];
}

/** The opening words up to CUT_MAX, stopping at the end of a clause marked by a comma. */
function cut(words: string[]): string[] {
  let end = 1;
  while (end < words.length && length(words.slice(0, end + 1)) <= CUT_MAX) end++;
  const clause = words.slice(0, end).findIndex((word) => word.endsWith(","));
  const kept = words.slice(0, clause >= 0 ? clause + 1 : end);
  kept[kept.length - 1] = kept.at(-1)!.replace(/,$/, "");
  return trimConnectors(kept);
}

/**
 * A title as one or two poster lines. The part before a colon is set whole when it is short;
 * otherwise its opening words are kept up to a length. Neither the mark nor its first line ever
 * ends on a connecting word such as "under", "in" or "and".
 */
export function posterLines(title: string): string[] {
  const head = title.split(":").map((part) => part.trim()).find(Boolean) ?? title;
  const words = head.split(/\s+/).filter(Boolean);

  let lines = balance(trimConnectors(words));
  const whole =
    length(words) <= WHOLE_MAX ||
    (length(words) <= LONG_WHOLE_MAX && lines.every((line) => line.length <= LINE_MAX));
  if (!whole) lines = balance(cut(words));
  return lines.map((line) => line.toUpperCase());
}
