import { AREAS } from "@/lib/constants";

/** Words that open a trailing adjunct ("… in the Courtyard"): a long head is cut before one. */
const ADJUNCTS = new Set([
  "in", "by", "at", "under", "on", "for", "with", "without", "from", "to", "into", "near", "over",
  "after", "before", "about", "through", "around", "between", "against", "-", "–",
]);
/** Words that join equals ("Black and White"): cut before only when nothing longer fits. */
const JOINS = new Set(["and", "&", "+", "of"]);
/** Articles bind to the word after them, on the same line. */
const ARTICLES = new Set(["the", "a", "an"]);
/** Fine inside a mark ("Laugh Till Lagos"), never at its end. */
const LINKS = new Set(["till", "until", "vs", "versus"]);
/** A wordmark never ends on one of these. */
const isConnector = (word: string) => {
  const lower = word.toLowerCase();
  return ADJUNCTS.has(lower) || JOINS.has(lower) || ARTICLES.has(lower) || LINKS.has(lower);
};

/** About this many characters a line, two lines at most; a head that only fits wider may run to 13. */
const LINE_MAX = 11;
const LINE_WIDE = 13;
/** A single word, or an article and its noun, may run this long on a line of its own. */
const UNIT_MAX = 13;

/** "Lagos in Black and White": the city is on every poster, so the mark starts after it. */
const PLACE_PREFIX = new RegExp(`^(lagos|${AREAS.join("|")})\\s+(in|at|on)\\s+(?=\\S)`, "i");

/** Drops trailing connectors, and the comma that closed a clause. */
function trimConnectors(words: string[]): string[] {
  const kept = [...words];
  while (kept.length > 1 && isConnector(kept.at(-1)!)) kept.pop();
  kept[kept.length - 1] = kept.at(-1)!.replace(/[,;]$/, "");
  return kept;
}

/** Words grouped so an article never ends a line: "the Flag" is one unit. */
function units(words: string[]): string[] {
  const grouped: string[] = [];
  let pending = "";
  for (const word of words) {
    const unit = pending ? `${pending} ${word}` : word;
    if (ARTICLES.has(word.toLowerCase())) pending = unit;
    else {
      // An article and a long noun that would overrun a line part again.
      if (pending && unit.length > UNIT_MAX) grouped.push(...unit.split(" "));
      else grouped.push(unit);
      pending = "";
    }
  }
  if (pending) grouped.push(...pending.split(" "));
  return grouped;
}

/** The words filled into lines of `width`, or null when they need more than two. */
function lay(words: string[], width = LINE_MAX): string[] | null {
  const lines: string[] = [];
  for (const unit of units(words)) {
    if (unit.length > UNIT_MAX) return null;
    const last = lines.at(-1);
    if (last && `${last} ${unit}`.length <= width) lines[lines.length - 1] = `${last} ${unit}`;
    else lines.push(unit);
  }
  return lines.length <= 2 ? lines : null;
}

/** The longest part of the head that ends before an opener and fits one of `widths`. */
function cutBefore(
  words: string[],
  opens: (word: string, before: string) => boolean,
  widths: number[],
): string[] | null {
  for (let end = words.length - 1; end >= 1; end--) {
    if (!opens(words[end].toLowerCase(), words[end - 1])) continue;
    for (const width of widths) {
      const before = lay(trimConnectors(words.slice(0, end)), width);
      if (before) return before;
    }
  }
  return null;
}

const beforeAdjunct = (word: string) => ADJUNCTS.has(word);
/** A join, an adjunct, or the end of a clause marked by a comma. */
const beforeAny = (word: string, before: string) =>
  ADJUNCTS.has(word) || JOINS.has(word) || /,$/.test(before);

/**
 * The head if it fits two lines; else the head before its trailing adjunct ("in the Courtyard");
 * else the head a little wider; else the head before any trailing phrase.
 */
function fitHead(words: string[]): string[] | null {
  return (
    lay(trimConnectors(words)) ??
    cutBefore(words, beforeAdjunct, [LINE_MAX]) ??
    lay(trimConnectors(words), LINE_WIDE) ??
    cutBefore(words, beforeAny, [LINE_MAX, LINE_WIDE])
  );
}

/**
 * A title's poster wordmark: one or two lines of about eleven characters. It is the head phrase
 * (before a colon, and before a trailing "in / by / under / and …" phrase when the whole head is
 * too long), never ends on a connecting word, and keeps an article with its noun.
 */
export function posterLines(title: string): string[] {
  const head = title.split(":").map((part) => part.trim()).find(Boolean) ?? title;
  const words = head.replace(PLACE_PREFIX, "").split(/\s+/).filter(Boolean);

  const fitted =
    fitHead(words) ??
    // A first word too long for any line ("Cybersecurity") gives way to the phrase after it.
    (words[0].length > LINE_MAX && words.length > 1 ? fitHead(words.slice(1)) : null);
  if (fitted) return fitted.map((line) => line.toUpperCase());

  // No phrase fits: the opening words, as far as two lines go.
  const kept: string[] = [];
  for (const word of words) {
    if (!lay([...kept, word])) break;
    kept.push(word);
  }
  // A first word longer than any line is set alone, whole; the width axis takes it in.
  if (!kept.length) return [words[0].toUpperCase()];
  return lay(trimConnectors(kept))!.map((line) => line.toUpperCase());
}
