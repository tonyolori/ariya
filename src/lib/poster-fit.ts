import { ADVANCE_100, ADVANCE_62, METRIC_CHARS } from "@/lib/archivo-metrics";

/** Archivo's width axis as the poster uses it: normal at most, the font's narrowest at least. */
const WDTH_MIN = 62;
const WDTH_MAX = 100;
const WIDEST = Math.max(...ADVANCE_100);

export type FitSpec = {
  /** The size the mark is set at when it fits. */
  size: number;
  /** The smallest size it may drop to once the width axis is used up. */
  floor: number;
  /** The width every line must fit, in the poster's own units. */
  maxWidth: number;
  /** Added after each character, as SVG letter-spacing is. */
  letterSpacing: number;
};

/** A card cover (400 x 120) and the featured hero (1344 x 336). */
export const POSTER_FIT = {
  cover: { size: 28, floor: 22, maxWidth: 200, letterSpacing: 0 },
  hero: { size: 80, floor: 72, maxWidth: 490, letterSpacing: -2 },
} satisfies Record<string, FitSpec>;

export type Fit = { size: number; stretch: number };

function advance(char: string, stretch: number): number {
  const index = METRIC_CHARS.indexOf(char);
  if (index < 0) return WIDEST;
  const t = (stretch - WDTH_MIN) / (WDTH_MAX - WDTH_MIN);
  return ADVANCE_62[index] + (ADVANCE_100[index] - ADVANCE_62[index]) * t;
}

/** How wide `line` sets at `size` and `stretch` (wdth, 62 to 100), in the same units as `size`. */
export function lineWidth(line: string, size: number, stretch: number, letterSpacing = 0): number {
  let em = 0;
  for (const char of line) em += advance(char, stretch);
  return (em / 1000) * size + letterSpacing * [...line].length;
}

/** The widest wdth at which `line` fits `maxWidth` at `size`, or null if even the narrowest is too wide. */
function stretchFor(line: string, size: number, spec: FitSpec): number | null {
  const narrow = lineWidth(line, size, WDTH_MIN, spec.letterSpacing);
  const normal = lineWidth(line, size, WDTH_MAX, spec.letterSpacing);
  if (normal <= spec.maxWidth) return WDTH_MAX;
  if (narrow > spec.maxWidth) return null;
  const exact = WDTH_MIN + ((spec.maxWidth - narrow) / (normal - narrow)) * (WDTH_MAX - WDTH_MIN);
  return Math.floor(exact * 2) / 2;
}

/**
 * One size and one width for every line of a wordmark. The width axis narrows the lettering first;
 * only past the font's narrowest does the size come down, and never below the floor.
 */
export function fitLettering(lines: string[], spec: FitSpec): Fit {
  for (let size = spec.size; size >= spec.floor; size--) {
    const stretches = lines.map((line) => stretchFor(line, size, spec));
    if (stretches.every((stretch) => stretch !== null)) {
      return { size, stretch: Math.min(...(stretches as number[])) };
    }
  }
  return { size: spec.floor, stretch: WDTH_MIN };
}
