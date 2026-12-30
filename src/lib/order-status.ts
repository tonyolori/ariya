export type EmailStatus = "sent" | "skipped_limit" | "failed" | "skipped_demo";

/** Enough of the address for the buyer to recognise it, not enough to read it off a screen. */
export function maskEmail(email: string): string {
  const trimmed = email.trim();
  const at = trimmed.lastIndexOf("@");
  if (at < 0) return "***";
  const first = Array.from(trimmed.slice(0, at))[0] ?? "";
  return `${first}***${trimmed.slice(at)}`;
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
