import { describe, expect, it } from "vitest";

import { vibeQuery } from "@/lib/vibe-query";

describe("vibeQuery", () => {
  it("is the title's most telling word, the category and the area", () => {
    expect(vibeQuery({ title: "Rooftop acoustic night", category: "music", area: "Lekki" })).toBe(
      "acoustic music in Lekki",
    );
  });

  it("never repeats the title outright", () => {
    const title = "Afrobeats brunch";
    expect(vibeQuery({ title, category: "food", area: "Ikoyi" })).not.toContain(title.toLowerCase());
  });

  it("skips words that say nothing about the vibe, the category or the area", () => {
    expect(vibeQuery({ title: "Lekki Comedy Night Live", category: "comedy", area: "Lekki" })).toBe(
      "comedy in Lekki",
    );
    expect(vibeQuery({ title: "The Big Tech Event", category: "tech", area: "Yaba" })).toBe(
      "tech in Yaba",
    );
  });

  it("drops punctuation and possessives from the chosen word", () => {
    expect(vibeQuery({ title: "Founders' Breakfast: Q1", category: "tech", area: "Ikeja" })).toBe(
      "breakfast tech in Ikeja",
    );
  });

  it("prefers the earlier word on a tie in length", () => {
    expect(vibeQuery({ title: "Salsa Tango", category: "nightlife", area: "Victoria Island" })).toBe(
      "salsa nightlife in Victoria Island",
    );
  });
});
