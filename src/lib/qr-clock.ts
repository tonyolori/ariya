import { LIMITS } from "@/lib/constants";

const WINDOW_MS = LIMITS.qrWindowSeconds * 1000;

/**
 * Until when a QR token received at `receivedAt` still gets in: the door accepts the current
 * window and the one before, so a token outlives its own window by one more.
 */
export function qrValidUntil(receivedAt: number, refreshInMs: number): number {
  return receivedAt + refreshInMs + LIMITS.qrAcceptedPreviousWindows * WINDOW_MS;
}

/** Ask again a little after the window turns, so the server is surely on the new one. */
export const QR_SETTLE_MS = 250;
/** How often a used ticket checks whether the door took its check-in back. */
export const USED_POLL_MS = 15_000;

/** When a ticket page should next ask for its code, from the answer it just had. */
export function nextQrCheck({ checkedIn, refreshInMs }: { checkedIn: boolean; refreshInMs: number }) {
  return checkedIn ? { used: true, inMs: USED_POLL_MS } : { used: false, inMs: refreshInMs + QR_SETTLE_MS };
}
