const SMALL_WORDS = new Set(
  ["a", "an", "the", "and", "of", "in", "at", "on", "by", "for", "with", "to", "&"],
);

const isSmall = (word: string) => SMALL_WORDS.has(word.toLowerCase());

/**
 * A title as one or two poster lines: the first part before a colon, at most three words, never
 * ending on a small word and never opening with a line that is only one.
 */
export function posterLines(title: string): string[] {
  const head = title.split(":").map((part) => part.trim()).find(Boolean) ?? title;
  const words = head.split(/\s+/).filter(Boolean).slice(0, 3);
  while (words.length > 1 && isSmall(words.at(-1)!)) words.pop();
  if (words.length === 1) return [words[0].toUpperCase()];

  const total = words.join(" ").length;
  let first = 1;
  while (first < words.length - 1 && words.slice(0, first + 1).join(" ").length <= total / 2 + 2) {
    first++;
  }
  if (first === 1 && isSmall(words[0]) && words.length > 2) first = 2;
  return [words.slice(0, first).join(" "), words.slice(first).join(" ")].map((line) =>
    line.toUpperCase(),
  );
}
