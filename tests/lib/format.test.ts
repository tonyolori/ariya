import { describe, expect, it } from "vitest";

import { formatNaira } from "@/lib/format";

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
