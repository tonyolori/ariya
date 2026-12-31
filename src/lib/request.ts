import { isIPv6 } from "node:net";

/** Hextets kept of an IPv6 address: one household or phone usually gets a whole /64. */
const IPV6_PREFIX_HEXTETS = 4;

/** The eight hextets of a valid IPv6 address, `::` expanded and an IPv4 tail converted. */
function hextets(address: string): string[] {
  let text = address;
  const v4 = text.match(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const [a, b, c, d] = v4.slice(1).map(Number);
    text = `${text.slice(0, v4.index)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head, tail] = text.split("::");
  const left = head ? head.split(":") : [];
  const right = tail === undefined ? [] : tail ? tail.split(":") : [];
  const missing = tail === undefined ? 0 : 8 - left.length - right.length;
  return [...left, ...Array<string>(missing).fill("0"), ...right].map((part) =>
    Number.parseInt(part, 16).toString(16),
  );
}

/**
 * What a visitor is counted as: an IPv4 address as it is, an IPv6 address by its /64, since
 * each device can pick any address inside that. An IPv4-mapped address counts as its IPv4.
 */
export function ipBucket(ip: string): string {
  const address = ip.replace(/^\[|\]$/g, "").split("%")[0];
  if (!isIPv6(address)) return ip;
  const parts = hextets(address.toLowerCase());
  if (parts.slice(0, 5).every((part) => part === "0") && parts[5] === "ffff") {
    const [high, low] = [parts[6], parts[7]].map((part) => Number.parseInt(part, 16));
    return [high >> 8, high & 255, low >> 8, low & 255].join(".");
  }
  return `${parts.slice(0, IPV6_PREFIX_HEXTETS).join(":")}::/64`;
}

/**
 * The caller's address as reported by the proxy, bucketed by `ipBucket`. Hash it before storing.
 * Trusts the leftmost `x-forwarded-for` entry: safe on Vercel, where the platform sets the
 * header, but spoofable behind a proxy that appends to what the client sent.
 */
export function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0].trim();
  return ipBucket(forwarded || req.headers.get("x-real-ip")?.trim() || "0.0.0.0");
}
