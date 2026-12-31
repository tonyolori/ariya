import { describe, expect, it } from "vitest";

import { periodLine } from "@/lib/period-line";

describe("periodLine", () => {
  it("names both days, the year and the Lagos time", () => {
    expect(periodLine(new Date("2026-12-23T23:28:00Z"), new Date("2026-12-30T23:28:00Z"))).toBe(
      "Thu 24 Dec to Thu 31 Dec 2026, 00:28 Lagos time",
    );
  });

  it("gives the start its own year when the week crosses one", () => {
    expect(periodLine(new Date("2026-12-28T09:00:00Z"), new Date("2027-01-04T09:00:00Z"))).toBe(
      "Mon 28 Dec 2026 to Mon 4 Jan 2027, 10:00 Lagos time",
    );
  });
});
