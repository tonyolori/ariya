/** The caller's address as reported by the proxy. Hash it before storing. */
export function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0].trim();
  return forwarded || req.headers.get("x-real-ip")?.trim() || "0.0.0.0";
}
