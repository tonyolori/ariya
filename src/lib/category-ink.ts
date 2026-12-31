import type { Category } from "@/lib/constants";
import { cssColor, PALETTE, type ColorToken } from "@/lib/palette";

type Strengths = {
  /** The line colour: dots, cover fills, the card's top rule. */
  ink: string;
  /** The same hue at AA on white, for dates and labels. */
  text: string;
  /** AA on the midnight field, for the hero's date. */
  light: string;
};

export type Ink = Strengths & {
  /** What reads on the ink itself, for lettering on a cover. */
  on: "night" | "porcelain";
  /** The same three as CSS variables, for inline styles in the DOM. Hex is for SVG and canvas. */
  css: Strengths;
};

function line(ink: ColorToken, text: ColorToken, light: ColorToken, on: Ink["on"]): Ink {
  return {
    ink: PALETTE[ink],
    text: PALETTE[text],
    light: PALETTE[light],
    on,
    css: { ink: cssColor(ink), text: cssColor(text), light: cssColor(light) },
  };
}

const SCARLET = line("scarlet", "scarlet-text", "scarlet-light", "porcelain");
const COBALT = line("cobalt", "cobalt-text", "cobalt-light", "porcelain");
const AMBER = line("amber", "amber-text", "amber", "night");
const GREEN = line("green", "green-text", "green", "night");
const ORANGE = line("orange", "orange-text", "orange", "night");
const MAGENTA = line("magenta", "magenta-text", "magenta-light", "porcelain");
const TEAL = line("teal", "teal-text", "teal", "night");
/** Unknown categories (none today) ride the night line. */
const NIGHT = line("night", "ink", "cobalt-light", "porcelain");

/** Each category runs on one line of the map. */
export const CATEGORY_INK: Record<Category, Ink> = {
  music: SCARLET,
  tech: COBALT,
  food: AMBER,
  nightlife: AMBER,
  family: GREEN,
  faith: GREEN,
  comedy: ORANGE,
  art: MAGENTA,
  sports: TEAL,
};

/** Categories in the order people look for a night out: the pills, the form, everywhere. */
export const CATEGORY_ORDER: Category[] = ["music", "nightlife", "food", "comedy", "tech", "art", "sports", "family", "faith"];

export const CATEGORY_LABEL: Record<Category, string> = {
  music: "Music",
  comedy: "Comedy",
  tech: "Tech",
  food: "Food",
  art: "Art",
  faith: "Faith",
  nightlife: "Nightlife",
  sports: "Sports",
  family: "Family",
};

export function inkFor(category: string): Ink {
  return CATEGORY_INK[category as Category] ?? NIGHT;
}

export function labelFor(category: string): string {
  return CATEGORY_LABEL[category as Category] ?? category;
}
