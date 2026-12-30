import { describe, expect, it } from "vitest";

import { posterLines } from "@/lib/poster-lines";

/** Words a poster wordmark must never end on, at the end of a line or of the whole mark. */
const DANGLING = /(^|\s)(UNDER|IN|AND|THE|OF|BY|AT|TO|FOR|WITH|ON|A|AN|FROM|TILL|&)$|:$/;

describe("posterLines", () => {
  it.each([
    // A short title is set whole.
    ["Lagos in Black and White", ["LAGOS IN BLACK", "AND WHITE"]],
    ["The Comedy Hour", ["THE COMEDY", "HOUR"]],
    ["Jazz", ["JAZZ"]],
    // A subtitle after a colon is left off.
    ["Amapiano Live: Keys, Log Drum and Voices", ["AMAPIANO", "LIVE"]],
    ["Open Air Orchestra: Film Themes", ["OPEN AIR", "ORCHESTRA"]],
    ["Ship It: Backend Engineers' Meetup", ["SHIP", "IT"]],
    ["Product Managers' Roundtable: Saying No", ["PRODUCT", "MANAGERS'"]],
    // A long title is cut, but never on a connecting word.
    ["Highlife Under the Almond Trees", ["HIGHLIFE"]],
    ["Acoustic Sundowner by the Water", ["ACOUSTIC", "SUNDOWNER"]],
    ["Storytime and Puppets in the Garden", ["STORYTIME", "AND PUPPETS"]],
    ["Teen Chess and Ayo Championship", ["TEEN CHESS", "AND AYO"]],
    // A slightly longer title is still set whole when both its lines stay short.
    ["Cybersecurity Capture the Flag", ["CYBERSECURITY", "CAPTURE THE FLAG"]],
    ["Laugh Till Lagos Traffic Clears", ["LAUGH TILL LAGOS", "TRAFFIC CLEARS"]],
    ["Grilled Fish on the Terrace", ["GRILLED FISH", "ON THE TERRACE"]],
    // A cut stops at a clause's comma, and a mark that ends up short is one line.
    ["Country Roads, Lagos Traffic Jam Session", ["COUNTRY", "ROADS"]],
    ["An Evening of Reflection and Shared Dates", ["AN EVENING"]],
    [": Untitled", ["UNTITLED"]],
  ])("sets %j as %j", (title, lines) => {
    expect(posterLines(title)).toEqual(lines);
  });

  it("never leaves a line dangling on a connecting word, across the seed", async () => {
    const { default: seed } = await import("../../seed/events.json");
    for (const { title } of seed as { title: string }[]) {
      for (const line of posterLines(title)) {
        expect(line, title).not.toMatch(DANGLING);
        expect(line, title).not.toBe("");
      }
    }
  });
});
