import { AREAS } from "@/lib/constants";
import { lineWidth, POSTER_FIT } from "@/lib/poster-fit";

/** Words that open a trailing adjunct ("… in the Courtyard"): a long head is cut before one. */
const ADJUNCTS = new Set([
  "in", "by", "at", "under", "on", "for", "with", "without", "from", "to", "into", "near", "over",
  "after", "before", "about", "through", "around", "between", "against", "-", "–",
]);
/** Words that join equals ("Black and White"): cut before only when nothing longer fits. */
const JOINS = new Set(["and", "&", "+", "of"]);
/** Articles open a line freely ("THE FLAG") but never close one. */
const ARTICLES = new Set(["the", "a", "an"]);
/** Fine at a line's edge ("LAUGH TILL / LAGOS"), never at the mark's end. */
const LINKS = new Set(["till", "until", "vs", "versus"]);

const lower = (word: string) => word.toLowerCase();
/** A connecting word: no line starts or ends on one. */
const isConnector = (word: string) => ADJUNCTS.has(lower(word)) || JOINS.has(lower(word));
/** "Chef's", "Managers'": it needs the noun after it on the same line. */
const isPossessive = (word: string) => /(['’]s|s['’])$/i.test(word);
const endsBadly = (word: string) => isConnector(word) || ARTICLES.has(lower(word)) || isPossessive(word);

/** About this many characters a line, two lines at most; a head that only fits wider, 13. */
const LINE_MAX = 11;
const LINE_WIDE = 13;
/** One word alone may run this long on a line at any width. */
const WORD_MAX = 13;
/** Not a width: lines up to 15 characters, if both posters can set them ("BLACK AND WHITE"). */
const MEASURED = Infinity;
const LINE_LONGEST = 15;

/** Whether a line fits both posters at their floor size and narrowest width. */
function fitsPosters(text: string): boolean {
  return Object.values(POSTER_FIT).every(
    (spec) => lineWidth(text.toUpperCase(), spec.floor, 62, spec.letterSpacing) <= spec.maxWidth,
  );
}

/** "Lagos in Black and White": the city is on every poster, so the mark starts after it. */
const PLACE_PREFIX = new RegExp(`^(lagos|${AREAS.join("|")})\\s+(in|at|on)\\s+(?=\\S)`, "i");

/** Drops what may not end a mark: connectors, articles, links, and the comma closing a clause. */
function trimEnd(words: string[]): string[] {
  const kept = [...words];
  const dangling = (word: string) => endsBadly(word) || LINKS.has(lower(word));
  while (kept.length > 1 && dangling(kept.at(-1)!)) kept.pop();
  kept[kept.length - 1] = kept.at(-1)!.replace(/[,;]$/, "");
  return kept;
}

/** Drops connectors that would open the mark ("and Innovation"). */
function trimStart(words: string[]): string[] {
  const kept = [...words];
  while (kept.length > 1 && isConnector(kept[0])) kept.shift();
  return kept;
}

function lineFits(words: string[], width: number, alone: boolean): boolean {
  const text = words.join(" ");
  const room = words.length === 1 ? Math.max(width, WORD_MAX) : width;
  // The mark's own end is trimmed already; a line ending inside it must stand on its own.
  const fits = width === MEASURED ? text.length <= LINE_LONGEST && fitsPosters(text) : text.length <= room;
  return fits && !isConnector(words[0]) && (alone || !endsBadly(words.at(-1)!));
}

/**
 * The words as one line, or two lines broken where neither line starts or ends on a connecting
 * word or a possessive; the longest first line that fits wins. Null when no layout fits `width`.
 */
function layout(words: string[], width = LINE_MAX): string[] | null {
  if (!words.length) return null;
  for (let first = words.length; first >= 1; first--) {
    const lines = [words.slice(0, first), words.slice(first)].filter((line) => line.length);
    if (lines.every((line, index) => lineFits(line, width, index === lines.length - 1))) {
      // A comma that closed a clause is not drawn at a line's end.
      return lines.map((line) => line.join(" ").replace(/[,;]$/, ""));
    }
  }
  return null;
}

/** The mark from `words` once trimmed, at the first of `widths` that fits. */
function lay(words: string[], widths: number[]): string[] | null {
  const trimmed = trimEnd(trimStart(words));
  for (const width of widths) {
    const lines = layout(trimmed, width);
    if (lines) return lines;
  }
  return null;
}

/** The longest part of the head that ends before an opener and fits one of `widths`. */
function cutBefore(words: string[], opens: (word: string, before: string) => boolean, widths: number[]) {
  for (let end = words.length - 1; end >= 1; end--) {
    if (!opens(lower(words[end]), words[end - 1])) continue;
    const before = lay(words.slice(0, end), widths);
    if (before) return before;
  }
  return null;
}

const beforeAdjunct = (word: string) => ADJUNCTS.has(word);
/** A join, an adjunct, or the end of a clause marked by a comma. */
const beforeAny = (word: string, before: string) => ADJUNCTS.has(word) || JOINS.has(word) || /,$/.test(before);

/**
 * The head if it fits two lines (a little wider if need be); else the head before its trailing
 * adjunct ("in the Courtyard"); else the head as wide as the posters allow; else the head before
 * any trailing phrase.
 */
function fitHead(words: string[]): string[] | null {
  return (
    lay(words, [LINE_MAX, LINE_WIDE]) ??
    cutBefore(words, beforeAdjunct, [LINE_MAX]) ??
    lay(words, [MEASURED]) ??
    cutBefore(words, beforeAny, [LINE_MAX, LINE_WIDE, MEASURED])
  );
}

/**
 * A title's poster wordmark: one or two lines of about eleven characters. It is the head phrase
 * (before a colon, and before a trailing "in / by / under / and …" phrase when the whole head is
 * too long). No line starts or ends on a connecting word, and none ends on an article or a
 * possessive: a possessor that cannot keep its noun gives way to it ("PRODUCT / ROUNDTABLE").
 */
export function posterLines(title: string): string[] {
  const head = title.split(":").map((part) => part.trim()).find(Boolean) ?? title;
  const words = head.replace(PLACE_PREFIX, "").split(/\s+/).filter(Boolean);
  const plain = words.filter((word) => !isPossessive(word));
  const rest = trimStart(words.slice(1));

  const fitted =
    fitHead(words) ??
    // "Product Managers' Roundtable": the possessor gives way to the noun it owns.
    (plain.length && plain.length < words.length ? fitHead(plain) : null) ??
    // A first word too long for any line ("Cybersecurity") gives way to the phrase after it.
    (words[0].length > LINE_MAX && rest.length ? fitHead(rest) : null);
  if (fitted) return fitted.map((line) => line.toUpperCase());

  // No phrase fits: the longest run of opening words that does.
  for (let end = words.length - 1; end >= 1; end--) {
    const lines = lay(words.slice(0, end), [LINE_MAX]);
    if (lines) return lines.map((line) => line.toUpperCase());
  }
  // A first word longer than any line is set alone, whole; the width axis takes it in.
  return [words[0].toUpperCase()];
}
