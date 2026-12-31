import { Resend } from "resend";

import { LIMITS } from "@/lib/constants";
import { env } from "@/lib/env";
import { SEED_TICKET_NOTE } from "@/lib/order-status";
import { PALETTE } from "@/lib/palette";
import { formatLagosDateTime } from "@/lib/time";
import { hit } from "@/server/ratelimit";

export const TICKET_SENDER = "Ariya <tickets@ariya.tonyolori.com>";
const RESEND_TIMEOUT_MS = 8000;

export type Mail = { to: string; subject: string; html: string; text: string };

export interface EmailProvider {
  send(mail: Mail): Promise<void>;
}

const resendProvider: EmailProvider = {
  async send({ to, subject, html, text }) {
    // The SDK reports failures, an aborted request included, in `error` instead of throwing.
    const { error } = await new Resend(env.RESEND_API_KEY).emails.send(
      { from: TICKET_SENDER, to, subject, html, text },
      { signal: AbortSignal.timeout(RESEND_TIMEOUT_MS) },
    );
    if (error) throw new Error(`Resend: ${error.name}: ${error.message}`);
  },
};

let fakeFailure: Error | undefined;

/** Test controls for the fake provider. */
export const fakeEmail = {
  sent: [] as Mail[],
  /** Makes every send fail until reset. */
  failWith(error: Error): void {
    fakeFailure = error;
  },
  reset(): void {
    fakeFailure = undefined;
    this.sent.length = 0;
  },
};

/** Stands in for Resend locally and in tests; env.ts rejects it in production. */
const fakeProvider: EmailProvider = {
  async send(mail) {
    if (fakeFailure) throw fakeFailure;
    fakeEmail.sent.push(mail);
  },
};

export function getEmailProvider(): EmailProvider {
  return env.EMAIL_PROVIDER === "resend" ? resendProvider : fakeProvider;
}

/** `skipped_demo`: a demo sandbox event, whose text a visitor wrote, so nothing is sent. */
export type EmailOutcome = "sent" | "skipped_limit" | "skipped_demo" | "failed";

export type TicketEmailInput = {
  to: string;
  buyerName: string;
  eventTitle: string;
  startsAt: Date;
  ticketUrls: string[];
  ipHash: string;
  /** An order on a sample event, which the daily job clears after a day. */
  seedEvent?: boolean;
};

const HTML_ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => HTML_ENTITIES[char]);

/**
 * Typed text must not add lines of its own to a subject or a plain-text body, nor hide
 * direction overrides and other invisible format characters in it. The zero-width joiner stays:
 * emoji such as 👩🏾‍💻 are built with it.
 */
const oneLine = (value: string) =>
  value
    .replace(/(?!\u200D)\p{Cf}/gu, "")
    .replace(/[\s\p{Cc}]+/gu, " ")
    .trim();

function ticketMail(input: TicketEmailInput): Mail {
  // Cut by code point, so the limit never leaves half a character behind.
  const name = Array.from(oneLine(input.buyerName))
    .slice(0, LIMITS.buyerNameMaxLength)
    .join("");
  const title = oneLine(input.eventTitle);
  const when = `${formatLagosDateTime(input.startsAt)} (Lagos time)`;

  const links = input.ticketUrls.map((url, index) => {
    const href = escapeHtml(url);
    return `<p style="margin:0 0 12px"><a href="${href}" style="color:${PALETTE["cobalt-text"]}">Ticket ${index + 1}</a><br><span style="font-size:12px;color:${PALETTE.mute};word-break:break-all">${href}</span></p>`;
  });
  const html = `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:${PALETTE.ink};max-width:560px">
<p>Hi ${escapeHtml(name)},</p>
<p>Your tickets for <strong>${escapeHtml(title)}</strong> are ready.</p>
<p>${when}</p>
${links.join("\n")}
${input.seedEvent ? `<p style="font-size:14px;color:${PALETTE.mute}">${escapeHtml(SEED_TICKET_NOTE)}</p>\n` : ""}<p style="font-size:14px;color:${PALETTE.mute}">Anyone with a ticket link can use that ticket, so share it only with the person it is for.</p>
</div>`;

  const text = [
    `Hi ${name},`,
    `Your tickets for ${title} are ready.`,
    when,
    input.ticketUrls.map((url, index) => `Ticket ${index + 1}: ${url}`).join("\n"),
    ...(input.seedEvent ? [SEED_TICKET_NOTE] : []),
    "Anyone with a ticket link can use that ticket, so share it only with the person it is for.",
  ].join("\n\n");

  return { to: input.to, subject: `Your tickets for ${title}`, html, text };
}

/** Sends within the per-buyer and daily limits. Never throws: a purchase does not depend on it. */
export async function sendTicketEmail(
  input: TicketEmailInput,
): Promise<Exclude<EmailOutcome, "skipped_demo">> {
  try {
    // Per IP first, so a buyer who is over their limit does not spend the shared daily cap.
    const perIp = await hit(`email:ip:${input.ipHash}`, LIMITS.emailsPerHourPerIp, 3600);
    if (!perIp.allowed) return "skipped_limit";
    const daily = await hit("email:daily", env.EMAIL_DAILY_CAP, 86_400);
    if (!daily.allowed) return "skipped_limit";

    await getEmailProvider().send(ticketMail(input));
    return "sent";
  } catch (error) {
    console.error("Could not send ticket email", error);
    return "failed";
  }
}
