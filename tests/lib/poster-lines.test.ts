import { describe, expect, it } from "vitest";

import { posterLines } from "@/lib/poster-lines";

/** Words a wordmark must never end on. */
const DANGLING = /(^|\s)(UNDER|IN|AND|THE|OF|BY|AT|TO|FOR|WITH|WITHOUT|ON|A|AN|FROM|TILL|&)$|[:,]$/;

describe("posterLines", () => {
  it.each([
    // The reviewer's examples.
    ["Jazz Quartet in the Courtyard", ["JAZZ", "QUARTET"]],
    ["Laugh Till Lagos Traffic Clears", ["LAUGH TILL", "LAGOS"]],
    ["Percussion Workshop and Jam", ["PERCUSSION", "WORKSHOP"]],
    ["Lagos in Black and White", ["BLACK AND", "WHITE"]],
    ["Cybersecurity Capture the Flag", ["CAPTURE", "THE FLAG"]],
    // A short head is set whole; an article stays with its noun.
    ["The Comedy Hour", ["THE COMEDY", "HOUR"]],
    ["Gbedu at the Junction", ["GBEDU AT", "THE JUNCTION"]],
    ["Jazz", ["JAZZ"]],
    // A subtitle after a colon is left off.
    ["Amapiano Live: Keys, Log Drum and Voices", ["AMAPIANO", "LIVE"]],
    ["Ship It: Backend Engineers' Meetup", ["SHIP IT"]],
    // A long head stops before its trailing "in / by / under / and …" phrase.
    ["Highlife Under the Almond Trees", ["HIGHLIFE"]],
    ["Storytime and Puppets in the Garden", ["STORYTIME", "AND PUPPETS"]],
    ["Family Movie Night Under the Stars", ["FAMILY", "MOVIE NIGHT"]],
    ["Acoustic Sundowner by the Water", ["ACOUSTIC", "SUNDOWNER"]],
    // A single long word takes a line of its own.
    ["Accessibility Matters: Web for Everyone", ["ACCESSIBILITY", "MATTERS"]],
    // A head that only fits two lines a little wider runs to 13 characters.
    ["Design Critique Club", ["DESIGN", "CRITIQUE CLUB"]],
    ["Baby and Me Music Circle", ["BABY AND ME", "MUSIC CIRCLE"]],
    // A comma closes a phrase, and "till" or "without" never ends a mark.
    ["Country Roads, Lagos Traffic Jam Session", ["COUNTRY", "ROADS"]],
    ["Amapiano Till", ["AMAPIANO"]],
    ["Cloud Without", ["CLOUD"]],
    ["Amapiano Till Sunrise", ["AMAPIANO TILL", "SUNRISE"]],
    // A place adjunct is dropped before the line widens; "of" holds its phrase together.
    ["Slow Brunch in the Garden", ["SLOW BRUNCH"]],
    ["An Evening of Reflection and Shared Dates", ["AN EVENING OF", "REFLECTION"]],
    [": Untitled", ["UNTITLED"]],
  ])("sets %j as %j", (title, lines) => {
    expect(posterLines(title)).toEqual(lines);
  });

  it("keeps every seed wordmark to two short lines that never end on a connecting word", async () => {
    const { default: seed } = await import("../../seed/events.json");
    for (const { title } of seed as { title: string }[]) {
      const lines = posterLines(title);
      expect(lines.length, title).toBeGreaterThanOrEqual(1);
      expect(lines.length, title).toBeLessThanOrEqual(2);
      for (const line of lines) {
        expect(line, title).not.toBe("");
        // About 11 characters a line, 13 at most.
        expect(line.length, `${title}: ${line}`).toBeLessThanOrEqual(13);
      }
      expect(lines.at(-1), title).not.toMatch(DANGLING);
    }
  });
});
