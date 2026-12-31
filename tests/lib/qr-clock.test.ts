import { describe, expect, it } from "vitest";

import { qrValidUntil } from "@/lib/qr-clock";

describe("qrValidUntil", () => {
  it("lasts to the end of its window plus the one previous window the door accepts", () => {
    expect(qrValidUntil(1_000, 12_000)).toBe(1_000 + 12_000 + 30_000);
  });
});
