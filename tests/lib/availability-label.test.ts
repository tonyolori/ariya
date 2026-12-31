import { describe, expect, it } from "vitest";

import { admitsFromName, buyerErrors, checkoutTotal, maxQuantity, tierAvailability } from "@/lib/availability-label";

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

describe("admitsFromName", () => {
  it("reads group tickets from the tier name", () => {
    expect(admitsFromName("Table for Four")).toBe(4);
    expect(admitsFromName("Table for Eight")).toBe(8);
    expect(admitsFromName("VIP Booth for 6")).toBe(6);
    expect(admitsFromName("Couple")).toBe(2);
  });

  it("leaves ordinary tickets and food alone", () => {
    expect(admitsFromName("Regular")).toBeNull();
    expect(admitsFromName("Tray for Two")).toBeNull();
    expect(admitsFromName("Table for One")).toBeNull();
  });
});

describe("buyerErrors", () => {
  it("passes a name and a whole email address", () => {
    expect(buyerErrors("Ada Obi", "ada@example.com")).toEqual({});
  });

  it("says what each empty or broken field needs", () => {
    expect(buyerErrors("  ", "")).toEqual({
      name: "Add the name the tickets should carry.",
      email: "Add the email address your tickets should go to.",
    });
    expect(buyerErrors("x".repeat(81), "ada@example").email).toMatch(/doesn't look complete/);
    expect(buyerErrors("x".repeat(81), "ada@example.com").name).toMatch(/80 characters/);
  });
});

describe("checkoutTotal", () => {
  it("is no figure at all until a ticket is chosen, so nothing reads as Free", () => {
    expect(checkoutTotal(null, 1)).toBeNull();
  });

  it("is the chosen ticket's price times how many, Free only for a free ticket", () => {
    expect(checkoutTotal(500_000, 3)).toBe("₦15,000");
    expect(checkoutTotal(0, 2)).toBe("Free");
  });
});
