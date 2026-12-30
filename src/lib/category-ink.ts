import type { Category } from "@/lib/constants";

export type Ink = {
  /** The line colour: dots, cover fills, the card's top rule. */
  ink: string;
  /** The same hue at AA on white, for dates and labels. */
  text: string;
  /** AA on the midnight field, for the hero's date. */
  light: string;
  /** What reads on the ink itself, for lettering on a cover. */
  on: "night" | "porcelain";
};

const SCARLET: Ink = { ink: "#e63946", text: "#c52a37", light: "#ff8a93", on: "porcelain" };
const COBALT: Ink = { ink: "#3a7bea", text: "#2160c9", light: "#8db4ff", on: "porcelain" };
const AMBER: Ink = { ink: "#f4b400", text: "#8a5e00", light: "#f4b400", on: "night" };
const GREEN: Ink = { ink: "#2bb673", text: "#17784a", light: "#2bb673", on: "night" };
const ORANGE: Ink = { ink: "#f07c26", text: "#b4520c", light: "#f07c26", on: "night" };
const MAGENTA: Ink = { ink: "#d6409f", text: "#b02a80", light: "#f08acb", on: "porcelain" };
const TEAL: Ink = { ink: "#14a3b8", text: "#0b7384", light: "#14a3b8", on: "night" };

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

/** Unknown categories (none today) ride the night line. */
export function inkFor(category: string): Ink {
  return CATEGORY_INK[category as Category] ?? { ...COBALT, ink: "#0e1b3d", text: "#0e1b3d" };
}

export function labelFor(category: string): string {
  return CATEGORY_LABEL[category as Category] ?? category;
}
