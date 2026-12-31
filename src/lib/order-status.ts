export type EmailStatus = "sent" | "skipped_limit" | "failed" | "skipped_demo";

/** Enough of the address for the buyer to recognise it, not enough to read it off a screen. */
export function maskEmail(email: string): string {
  const trimmed = email.trim();
  const at = trimmed.lastIndexOf("@");
  if (at < 0) return "***";
  const first = Array.from(trimmed.slice(0, at))[0] ?? "";
  return `${first}***${trimmed.slice(at)}`;
}

/** An email is sent within seconds of payment; one still unrecorded after this never went. */
const EMAIL_SETTLE_MS = 5 * 60_000;

/**
 * The email outcome to show: an outcome never recorded (an interrupted request, or an order
 * from before outcomes were kept) reads as not sent once the email had time to go.
 */
export function shownEmailStatus(
  status: EmailStatus | null,
  paidAt: Date | null,
  now = new Date(),
): EmailStatus | null {
  if (status !== null || !paidAt) return status;
  return now.getTime() - paidAt.getTime() >= EMAIL_SETTLE_MS ? "failed" : null;
}

const NOT_EMAILED = "We couldn't email your tickets this time. Keep this page, or open each ticket below.";

/** What the order page says about the ticket email. Null while the outcome is not yet known. */
export function emailStatusLine(status: EmailStatus | null, email: string): string | null {
  switch (status) {
    case "sent":
      return `We've emailed your tickets to ${maskEmail(email)}`;
    case "skipped_limit":
    case "failed":
      return NOT_EMAILED;
    case "skipped_demo":
      return "Demo event: your tickets are right here, so no email was sent.";
    default:
      return null;
  }
}

/**
 * For orders on Ariya's sample (seed) events, which the daily job clears after a day so the
 * catalogue stays fresh for the next visitor.
 */
export const SEED_TICKET_NOTE =
  "Demo ticket: kept for 24 hours. Ariya's sample events reset daily, so this order is cleared after a day.";
