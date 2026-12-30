/**
 * The code printed under a ticket's QR (ARY-1D59-C4D8), however it was typed. It is for help with
 * an order, never for the door: only the rotating QR text checks a ticket in.
 */
export function isPrintedCode(text: string): boolean {
  return /^ARY[\s\-–—]*[0-9A-F]{4}[\s\-–—]*[0-9A-F]{4}$/i.test(text.trim());
}

/**
 * Whether a camera read should be checked. Reads that arrive while the scanner is busy are dropped
 * without being remembered, so the same QR is read again once it is free; only a code the camera
 * already got an answer for is skipped, because it stays in view after the scan.
 */
export function shouldCheckCameraRead(
  text: string,
  state: { checking: boolean; holding: boolean; lastVerdictToken: string | null },
): boolean {
  return !state.checking && !state.holding && text !== state.lastVerdictToken;
}
