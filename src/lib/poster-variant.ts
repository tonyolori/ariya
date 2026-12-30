/** FNV-1a, then a murmur3 finish so every bit depends on the whole title. */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (const char of text) {
    value ^= char.codePointAt(0)!;
    value = Math.imul(value, 0x01000193);
  }
  value ^= value >>> 16;
  value = Math.imul(value, 0x85ebca6b);
  value ^= value >>> 13;
  value = Math.imul(value, 0xc2b2ae35);
  value ^= value >>> 16;
  return value >>> 0;
}

export type PosterVariant = {
  /** 0 the category's ink, 1 the night, 2 porcelain. */
  ground: number;
  /** Which of the category's three motifs. */
  variant: number;
};

/**
 * The poster an event draws, from its title alone, so it is the same on every page and in every
 * list. A sandbox copy keeps its seed's title, so it turns both choices one step on: it never
 * shares its seed's cover, and the same copy always draws alike.
 */
export function posterVariant(title: string, { copy = false }: { copy?: boolean } = {}): PosterVariant {
  const value = hash(title);
  const turn = copy ? 1 : 0;
  return { ground: ((value & 0xffff) + turn) % 3, variant: ((value >>> 16) + turn) % 3 };
}
