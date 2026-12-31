import { LIMITS } from "@/lib/constants";
import { formatNaira } from "@/lib/format";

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

const NUMBER_WORDS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, eight: 8, ten: 10, twelve: 12 };

/**
 * How many people one ticket of this tier lets in, when its name says so: "Table for Four",
 * "Booth for 6", "Couple". Null for an ordinary ticket, and for things that aren't entry
 * ("Tray for Two" is food).
 */
export function admitsFromName(name: string): number | null {
  if (/^couple\b/i.test(name.trim())) return 2;
  const match = /\b(?:table|booth|group|team) for (\w+)\b/i.exec(name);
  if (!match) return null;
  const word = match[1].toLowerCase();
  const count = NUMBER_WORDS[word] ?? (/^\d+$/.test(word) ? Number(word) : NaN);
  return Number.isInteger(count) && count > 1 ? count : null;
}

export type BuyerErrors = { name?: string; email?: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The checkout's own check of the buyer fields, said beside each field before anything is sent. */
export function buyerErrors(name: string, email: string): BuyerErrors {
  const errors: BuyerErrors = {};
  const trimmed = name.trim();
  if (!trimmed) errors.name = "Add the name the tickets should carry.";
  else if (trimmed.length > LIMITS.buyerNameMaxLength) {
    errors.name = `Keep the name to ${LIMITS.buyerNameMaxLength} characters.`;
  }
  if (!email.trim()) errors.email = "Add the email address your tickets should go to.";
  else if (!EMAIL.test(email.trim())) errors.email = "That email address doesn't look complete. Check it for typos.";
  return errors;
}

/** The checkout total: none until a ticket is chosen, so an empty choice never reads as "Free". */
export function checkoutTotal(priceKobo: number | null, count: number): string | null {
  return priceKobo === null ? null : formatNaira(priceKobo * count);
}
