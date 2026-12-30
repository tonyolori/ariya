import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

import { ipHash, randomKey } from "@/lib/hash";

describe("ipHash", () => {
  it("is the first 32 hex chars of HMAC-SHA256(secret, ip)", () => {
    const expected = createHmac("sha256", "s3cret").update("203.0.113.7").digest("hex").slice(0, 32);
    expect(ipHash("203.0.113.7", "s3cret")).toBe(expected);
  });

  it("defaults to IP_HASH_SECRET from env", () => {
    expect(ipHash("203.0.113.7")).toBe(ipHash("203.0.113.7", "test-ip-hash-secret"));
  });
});

describe("randomKey", () => {
  it("is base64url of 24 random bytes by default", () => {
    expect(randomKey()).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(randomKey()).not.toBe(randomKey());
  });

  it("takes a byte length", () => {
    expect(Buffer.from(randomKey(12), "base64url")).toHaveLength(12);
  });
});
