import { describe, expect, it } from "vitest";

import { posterLines } from "@/lib/poster-lines";

describe("posterLines", () => {
  it.each([
    ["Acoustic Sundowner by the Water", ["ACOUSTIC", "SUNDOWNER"]],
    ["Amapiano Live: Keys, Log Drum and Voices", ["AMAPIANO", "LIVE"]],
    ["Jazz", ["JAZZ"]],
    ["Open Air Orchestra: Film Themes", ["OPEN AIR", "ORCHESTRA"]],
    ["Highlife Under the Almond Trees", ["HIGHLIFE", "UNDER"]],
    ["The Comedy Hour", ["THE COMEDY", "HOUR"]],
    [": Untitled", ["UNTITLED"]],
  ])("sets %j as %j", (title, lines) => {
    expect(posterLines(title)).toEqual(lines);
  });
});
