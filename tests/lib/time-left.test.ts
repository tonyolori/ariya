import { describe, expect, it } from "vitest";

import { shortTimeLeft, timeLeft } from "@/lib/time-left";

const NOW = new Date("2030-01-04T12:00:00Z");
const after = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

describe("timeLeft", () => {
  it("rounds to the nearest hour from two hours up", () => {
    expect(timeLeft(after(24 * 60), NOW)).toBe("about 24 hours");
    expect(timeLeft(after(23 * 60 + 20), NOW)).toBe("about 23 hours");
    expect(timeLeft(after(22 * 60 + 40), NOW)).toBe("about 23 hours");
    expect(timeLeft(after(120), NOW)).toBe("about 2 hours");
  });

  it("says an hour between one and two hours", () => {
    expect(timeLeft(after(60), NOW)).toBe("about an hour");
    expect(timeLeft(after(119), NOW)).toBe("about an hour");
  });

  it("counts minutes under an hour", () => {
    expect(timeLeft(after(59), NOW)).toBe("59 minutes");
    expect(timeLeft(after(1), NOW)).toBe("1 minute");
  });

  it("never goes below a minute", () => {
    expect(timeLeft(new Date(NOW.getTime() + 20_000), NOW)).toBe("less than a minute");
    expect(timeLeft(after(-5), NOW)).toBe("less than a minute");
  });
});

describe("shortTimeLeft", () => {
  const now = new Date("2030-01-01T12:00:00Z");
  const at = (ms: number) => new Date(now.getTime() + ms);

  it("fits a small phone's header: hours, minutes, or under a minute", () => {
    expect(shortTimeLeft(at(22.4 * 3_600_000), now)).toBe("22h");
    expect(shortTimeLeft(at(80 * 60_000), now)).toBe("1h");
    expect(shortTimeLeft(at(45 * 60_000 + 30_000), now)).toBe("45m");
    expect(shortTimeLeft(at(20_000), now)).toBe("<1m");
  });
});
