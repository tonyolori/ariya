/**
 * Every Midnight Lines colour, for code that cannot use the CSS tokens: SVG presentation
 * attributes, canvas, email and the QR. The same values are the `--color-*` tokens in
 * globals.css, and a test keeps the two identical. In the DOM, prefer `cssColor`.
 */
export const PALETTE = {
  night: "#0e1b3d",
  "night-2": "#18284f",
  "night-3": "#2b3c6b",
  abyss: "#05070f",
  porcelain: "#f5f3ee",
  "porcelain-2": "#c3c9da",
  "porcelain-3": "#8e98b6",
  white: "#ffffff",
  paper: "#faf9f6",
  ink: "#0e1b3d",
  "ink-2": "#3a4257",
  mute: "#5b6173",
  line: "#e4e2dc",
  "line-2": "#d2cfc6",
  "line-3": "#8c877c",
  scarlet: "#e63946",
  "scarlet-text": "#c52a37",
  "scarlet-light": "#ff8a93",
  cobalt: "#3a7bea",
  "cobalt-text": "#2160c9",
  "cobalt-light": "#8db4ff",
  amber: "#f4b400",
  "amber-press": "#dca200",
  "amber-text": "#8a5e00",
  green: "#2bb673",
  "green-text": "#17784a",
  orange: "#f07c26",
  "orange-text": "#b4520c",
  magenta: "#d6409f",
  "magenta-text": "#b02a80",
  "magenta-light": "#f08acb",
  teal: "#14a3b8",
  "teal-text": "#0b7384",
  "scarlet-wash": "#fdecee",
  "amber-wash": "#fff6d9",
  "green-wash": "#e6f6ee",
  "cobalt-wash": "#ebf1fd",
} as const;

export type ColorToken = keyof typeof PALETTE;

/** The token as a CSS value, for inline styles: it follows the theme if a value ever changes. */
export const cssColor = (token: ColorToken) => `var(--color-${token})`;
