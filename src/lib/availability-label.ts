import { LIMITS } from "@/lib/constants";

export type TierAvailability =
  | { state: "sold_out"; label: string }
  | { state: "low"; label: string }
  | { state: "available" };

/** Below this share of capacity, the page says how few are left. */
const LOW_SHARE = 0.1;

export function tierAvailability(remaining: number, capacity: number): TierAvailability {
  if (remaining <= 0) return { state: "sold_out", label: "Sold out" };
  if (remaining < capacity * LOW_SHARE) return { state: "low", label: `Only ${remaining} left` };
  return { state: "available" };
}

/** The largest quantity one order may ask for. */
export function maxQuantity(remaining: number): number {
  return Math.max(0, Math.min(remaining, LIMITS.maxTicketsPerOrder));
}
