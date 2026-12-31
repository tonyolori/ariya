import { LIMITS } from "@/lib/constants";

const WINDOW_MS = LIMITS.qrWindowSeconds * 1000;

/**
 * Until when a QR token received at `receivedAt` still gets in: the door accepts the current
 * window and the one before, so a token outlives its own window by one more.
 */
export function qrValidUntil(receivedAt: number, refreshInMs: number): number {
  return receivedAt + refreshInMs + LIMITS.qrAcceptedPreviousWindows * WINDOW_MS;
}
