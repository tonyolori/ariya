import { describe, expect, it } from "vitest";

import { posterLines } from "@/lib/poster-lines";

const CONNECTOR = "UNDER|IN|AND|OF|BY|AT|TO|FOR|WITH|WITHOUT|ON|FROM|&";
/** No line ends on a connector, an article or a possessive ("CHEF'S", "MANAGERS'"). */
const BAD_END = new RegExp(`(^|\\s)(${CONNECTOR}|THE|A|AN)$|['’]S?$|S['’]$|[:,]$`);
/** No line opens on a connector; an article may open one ("THE FLAG"). */
const BAD_START = new RegExp(`^(${CONNECTOR})(\\s|$)`);

describe("posterLines", () => {
  it.each([
    // The reviewer's examples.
    ["Jazz Quartet in the Courtyard", ["JAZZ", "QUARTET"]],
    ["Laugh Till Lagos Traffic Clears", ["LAUGH TILL", "LAGOS"]],
    ["Percussion Workshop and Jam", ["PERCUSSION", "WORKSHOP"]],
    ["Lagos in Black and White", ["BLACK AND WHITE"]],
    ["Cybersecurity Capture the Flag", ["CAPTURE", "THE FLAG"]],
    // A short head is set whole; an article stays with its noun.
    ["The Comedy Hour", ["THE COMEDY", "HOUR"]],
    ["Gbedu at the Junction", ["GBEDU"]],
    ["Women in Code: Lightning Talks", ["WOMEN IN CODE"]],
    ["Jazz", ["JAZZ"]],
    // A subtitle after a colon is left off.
    ["Amapiano Live: Keys, Log Drum and Voices", ["AMAPIANO", "LIVE"]],
    ["Ship It: Backend Engineers' Meetup", ["SHIP IT"]],
    // A long head stops before its trailing "in / by / under / and …" phrase.
    ["Highlife Under the Almond Trees", ["HIGHLIFE"]],
    ["Storytime and Puppets in the Garden", ["STORYTIME"]],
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
    // No line opens or closes on a connector, so a trailing adjunct is dropped instead.
    ["Slow Brunch in the Garden", ["SLOW BRUNCH"]],
    ["An Evening of Reflection and Shared Dates", ["AN EVENING"]],
    // A line never ends on a possessive: the possessor gives way to the noun it owns.
    ["Product Managers' Roundtable: Saying No", ["PRODUCT", "ROUNDTABLE"]],
    ["Fintech Founders' Office Hours", ["FINTECH", "OFFICE HOURS"]],
    ["Chef's Counter: Seven Courses from the Delta", ["CHEF'S COUNTER"]],
    // A first word too long for any line gives way to the phrase after it, less its connector.
    ["Entrepreneurship and Innovation", ["INNOVATION"]],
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
        // About 11 characters a line; a longer one must fit both posters (poster-fit's sweep).
        expect(line.length, `${title}: ${line}`).toBeLessThanOrEqual(15);
        expect(line, title).not.toMatch(BAD_START);
        expect(line, title).not.toMatch(BAD_END);
      }
      expect(lines.at(-1), title).not.toMatch(/(^|\s)(TILL|UNTIL)$/);
    }
  });
});
