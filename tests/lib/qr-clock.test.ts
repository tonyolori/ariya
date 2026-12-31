import { describe, expect, it } from "vitest";

import { nextQrCheck, qrValidUntil, USED_POLL_MS } from "@/lib/qr-clock";

describe("qrValidUntil", () => {
  it("lasts to the end of its window plus the one previous window the door accepts", () => {
    expect(qrValidUntil(1_000, 12_000)).toBe(1_000 + 12_000 + 30_000);
  });
});

describe("nextQrCheck", () => {
  it("asks again just after the window turns for a live ticket", () => {
    expect(nextQrCheck({ checkedIn: false, refreshInMs: 12_000 })).toEqual({ used: false, inMs: 12_250 });
  });

  it("keeps a slow watch on a used ticket, so an undo at the door brings the code back", () => {
    expect(nextQrCheck({ checkedIn: true, refreshInMs: 12_000 })).toEqual({ used: true, inMs: USED_POLL_MS });
    expect(USED_POLL_MS).toBe(15_000);
  });
});
