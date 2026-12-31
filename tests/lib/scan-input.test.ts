import { describe, expect, it } from "vitest";

import { isPrintedCode, shouldCheckCameraRead } from "@/lib/scan-input";

describe("isPrintedCode", () => {
  it("recognises the code printed under a ticket's QR, however it was typed", () => {
    for (const text of ["ARY-1D59-C4D8", "ary-1d59-c4d8", " ARY 1D59 C4D8 ", "ary1d59c4d8", "ARY–1D59–C4D8"]) {
      expect(isPrintedCode(text), text).toBe(true);
    }
  });

  it("does not take a scan token or other text for it", () => {
    const token = "6f1d2c3a-1111-4111-8111-111111111111.66912345.abcdefghijklmnopqrstuv";
    for (const text of [token, "ARY-1D59", "ARY-1D59-C4D8-0000", "ARX-1D59-C4D8", "ARY-1G59-C4D8", ""]) {
      expect(isPrintedCode(text), text).toBe(false);
    }
  });
});

describe("shouldCheckCameraRead", () => {
  const idle = { checking: false, holding: false, lastVerdictToken: null };

  it("checks a fresh read when the scanner is free", () => {
    expect(shouldCheckCameraRead("token-a", idle)).toBe(true);
  });

  it("skips reads while a check is in flight or an answer is on screen, without remembering them", () => {
    expect(shouldCheckCameraRead("token-a", { ...idle, checking: true })).toBe(false);
    expect(shouldCheckCameraRead("token-a", { ...idle, holding: true })).toBe(false);
    // Nothing was recorded, so the same code read again once free is checked.
    expect(shouldCheckCameraRead("token-a", idle)).toBe(true);
  });

  it("reads each code the camera already answered only once", () => {
    const answered = { ...idle, lastVerdictToken: "token-a" };
    expect(shouldCheckCameraRead("token-a", answered)).toBe(false);
    expect(shouldCheckCameraRead("token-b", answered)).toBe(true);
  });
});

describe("a read whose check failed", () => {
  const idle = { checking: false, holding: false, lastVerdictToken: null };
  const failed = { token: "token-a", at: 10_000 };

  it("waits three seconds before the same code is tried again", () => {
    expect(shouldCheckCameraRead("token-a", { ...idle, failed, now: 12_999 })).toBe(false);
    expect(shouldCheckCameraRead("token-a", { ...idle, failed, now: 13_000 })).toBe(true);
  });

  it("doesn't hold up a different code", () => {
    expect(shouldCheckCameraRead("token-b", { ...idle, failed, now: 10_001 })).toBe(true);
  });
});
