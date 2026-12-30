import { describe, expect, it } from "vitest";

import { maxQuantity, tierAvailability } from "@/lib/availability-label";

describe("tierAvailability", () => {
  it.each([
    [0, 100, { state: "sold_out", label: "Sold out" }],
    [-2, 100, { state: "sold_out", label: "Sold out" }],
    [9, 100, { state: "low", label: "Only 9 left" }],
    [1, 5, { state: "available" }],
    [10, 100, { state: "available" }],
    [100, 100, { state: "available" }],
  ] as const)("%i left of %i is %j", (remaining, capacity, expected) => {
    expect(tierAvailability(remaining, capacity)).toEqual(expected);
  });
});

describe("maxQuantity", () => {
  it.each([
    [0, 0],
    [3, 3],
    [10, 10],
    [250, 10],
  ])("allows at most %i -> %i", (remaining, max) => {
    expect(maxQuantity(remaining)).toBe(max);
  });
});
