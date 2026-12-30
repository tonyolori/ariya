import { describe, expect, it } from "vitest";

import { fitLettering, lineWidth, POSTER_FIT } from "@/lib/poster-fit";
import { posterLines } from "@/lib/poster-lines";

describe("lineWidth", () => {
  it("interpolates the measured advances along the width axis", () => {
    // "A" is 530 at wdth 62 and 778 at wdth 100, in thousandths of an em.
    expect(lineWidth("A", 1000, 62)).toBe(530);
    expect(lineWidth("A", 1000, 100)).toBe(778);
    expect(lineWidth("A", 1000, 81)).toBeCloseTo(654, 0);
    expect(lineWidth("AA", 100, 100, -2)).toBeCloseTo(151.6, 1);
  });

  it("counts an unknown character as the widest glyph", () => {
    expect(lineWidth("Ж", 1000, 100)).toBe(1000);
  });
});

describe("fitLettering", () => {
  const cover = POSTER_FIT.cover;

  it("keeps a short mark at full size and normal width", () => {
    expect(fitLettering(["JAZZ"], cover)).toEqual({ size: 28, stretch: 100 });
  });

  it("narrows a longer line with the width axis before it gives up size", () => {
    const fit = fitLettering(["PERCUSSION", "WORKSHOP"], cover);
    expect(fit.size).toBe(28);
    expect(fit.stretch).toBeLessThan(100);
    expect(fit.stretch).toBeGreaterThanOrEqual(62);
    expect(lineWidth("PERCUSSION", fit.size, fit.stretch)).toBeLessThanOrEqual(cover.maxWidth);
  });

  it("drops the size only once the narrowest width is not enough, never below the floor", () => {
    const fit = fitLettering(["WWWWWWWWWWWWW"], cover);
    expect(fit.stretch).toBe(62);
    expect(fit.size).toBeLessThan(28);
    expect(fit.size).toBeGreaterThanOrEqual(cover.floor);
  });

  it.each(["cover", "hero"] as const)("fits every seed wordmark on the %s at or above its floor", async (kind) => {
    const spec = POSTER_FIT[kind];
    const { default: seed } = await import("../../seed/events.json");
    for (const { title } of seed as { title: string }[]) {
      const lines = posterLines(title);
      const fit = fitLettering(lines, spec);
      expect(fit.size, title).toBeGreaterThanOrEqual(spec.floor);
      for (const line of lines) {
        expect(lineWidth(line, fit.size, fit.stretch, spec.letterSpacing), title).toBeLessThanOrEqual(spec.maxWidth);
      }
    }
  });
});
