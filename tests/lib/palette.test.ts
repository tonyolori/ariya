import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { CATEGORY_INK } from "@/lib/category-ink";
import { cssColor, PALETTE } from "@/lib/palette";

/** The `--color-*` tokens declared in the @theme block of globals.css. */
function themeColors(): Record<string, string> {
  const css = readFileSync("src/app/globals.css", "utf8");
  const theme = css.slice(css.indexOf("@theme static {"), css.indexOf("@keyframes"));
  return Object.fromEntries(
    [...theme.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-f]{6});/gi)].map(([, name, value]) => [
      name,
      value.toLowerCase(),
    ]),
  );
}

describe("palette", () => {
  it("is exactly the @theme colour tokens in globals.css, both ways", () => {
    const theme = themeColors();
    expect(Object.keys(theme).length).toBeGreaterThan(30);
    expect(PALETTE).toEqual(theme);
  });

  it("gives every category ink from the palette", () => {
    const values = new Set<string>(Object.values(PALETTE));
    for (const ink of Object.values(CATEGORY_INK)) {
      for (const value of [ink.ink, ink.text, ink.light]) expect(values).toContain(value);
      for (const value of Object.values(ink.css)) expect(value).toMatch(/^var\(--color-[a-z0-9-]+\)$/);
    }
  });

  it("names tokens as CSS variables", () => {
    expect(cssColor("night-2")).toBe("var(--color-night-2)");
  });
});
