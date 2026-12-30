import { describe, expect, it } from "vitest";

import { formatAmount, formatNaira } from "@/lib/format";

describe("formatNaira", () => {
  it.each([
    [750_000, "₦7,500"],
    [5_000_000, "₦50,000"],
    [750_050, "₦7,500.50"],
    [0, "Free"],
  ])("formats %i kobo as %s", (kobo, expected) => {
    expect(formatNaira(kobo)).toBe(expected);
  });
});

describe("formatAmount", () => {
  it("is a naira amount even at zero, for revenue rather than prices", () => {
    expect(formatAmount(0)).toBe("₦0");
    expect(formatAmount(54_000_000)).toBe("₦540,000");
    expect(formatAmount(750_050)).toBe("₦7,500.50");
  });
});
