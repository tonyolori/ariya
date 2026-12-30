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
 * The poster an event draws, from its title. A sandbox copy keeps its seed's title, so it turns
 * both choices one step on: it never shares its seed's cover, and the same copy always draws alike.
 */
export function posterVariant(title: string, { copy = false }: { copy?: boolean } = {}): PosterVariant {
  const value = hash(title);
  const turn = copy ? 1 : 0;
  return { ground: ((value & 0xffff) + turn) % 3, variant: ((value >>> 16) + turn) % 3 };
}

const NEIGHBOURS = 3;

/**
 * Posters for a list in reading order. A card whose poster matches a same-category card within the
 * previous three (its left neighbours and the one above it in a three-column grid) steps to the
 * next motif, then the next ground, until it looks different.
 */
export function spreadVariants(
  events: readonly { title: string; category: string; copy?: boolean }[],
): PosterVariant[] {
  const looks: PosterVariant[] = [];
  events.forEach((event, index) => {
    const from = Math.max(0, index - NEIGHBOURS);
    const near = looks.filter((_, at) => at >= from && events[at].category === event.category);
    const taken = (look: PosterVariant) =>
      near.some((other) => other.ground === look.ground && other.variant === look.variant);
    let look = posterVariant(event.title, { copy: event.copy });
    // Nine looks in all: the next motif each step, and the next ground every third.
    for (let step = 1; step < 9 && taken(look); step++) {
      look = { ground: (look.ground + (step % 3 === 0 ? 1 : 0)) % 3, variant: (look.variant + 1) % 3 };
    }
    looks.push(look);
  });
  return looks;
}
