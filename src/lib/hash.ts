import { createHmac, randomBytes } from "node:crypto";

import { LIMITS } from "@/lib/constants";
import { env } from "@/lib/env";

/** IPs are never stored raw; this is what goes in the database. */
export function ipHash(ip: string, secret: string = env.IP_HASH_SECRET): string {
  return createHmac("sha256", secret).update(ip).digest("hex").slice(0, LIMITS.ipHashLength);
}

export function randomKey(bytes = 24): string {
  return randomBytes(bytes).toString("base64url");
}
