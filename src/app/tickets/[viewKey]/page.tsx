import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";

import { RotatingQr } from "@/app/tickets/[viewKey]/RotatingQr";
import { DoorPanel, TicketDoorState } from "@/app/tickets/[viewKey]/TicketDoor";
import { TicketNav } from "@/app/tickets/[viewKey]/TicketNav";
import { SearchBox } from "@/app/search/SearchBox";
import { PrivateBadge } from "@/components/Badge";
import { Field } from "@/components/Field";
import { MetaLine } from "@/components/EventHero";
import { PosterCover } from "@/components/PosterArt";
import { SiteHeader } from "@/components/SiteHeader";
import { admitsFromName } from "@/lib/availability-label";
import { inkFor } from "@/lib/category-ink";
import { LIMITS } from "@/lib/constants";
import { SEED_TICKET_NOTE } from "@/lib/order-status";
import { QR_OPTIONS } from "@/lib/qr-options";
import { cardDate } from "@/lib/display-date";
import { ticketByViewKey } from "@/server/orders-view";
import { qrToken } from "@/server/tickets";

export const metadata: Metadata = { title: "Your ticket", robots: { index: false } };

const WINDOW_MS = LIMITS.qrWindowSeconds * 1000;

/** One ticket, ready for the door. The view key is an unguessable capability. */
export default async function TicketPage({ params }: PageProps<"/tickets/[viewKey]">) {
  const { viewKey } = await params;
  const ticket = await ticketByViewKey(viewKey);
  if (!ticket) notFound();

  // The first code is drawn here, so the box is never empty while the page loads.
  const now = new Date();
  const token = qrToken(ticket.id, now);
  const initial = {
    token,
    dataUrl: await QRCode.toDataURL(token, QR_OPTIONS),
    refreshInMs: WINDOW_MS - (now.getTime() % WINDOW_MS),
  };
  const { event } = ticket;
  const ink = inkFor(event.category);
  const checkedIn = ticket.checkedInAt !== null;
  const admits = admitsFromName(ticket.tierName);

  return (
    <>
      <Field>
        <SiteHeader search={<SearchBox />} />
        <div className="page pt-5 pb-6 md:pt-10 md:pb-11">
          <h1 className="stretch-display text-xl font-extrabold tracking-[-0.025em] text-balance lg:text-2xl">
            {event.title}
          </h1>
          <div className="mt-3">
            <MetaLine {...event} />
          </div>
        </div>
      </Field>

      <main id="main" className="page pt-8 pb-16">
        <TicketDoorState checkedInAt={ticket.checkedInAt?.toISOString() ?? null}>
          <div className="mx-auto grid max-w-[54rem] grid-cols-[minmax(0,1fr)] items-start gap-8 md:grid-cols-[22rem_minmax(0,1fr)] md:gap-12">
            <article aria-label="Ticket" className="overflow-hidden rounded-card border border-line">
              {/* On a phone the title is just above, so the code comes first instead of the poster. */}
              <PosterCover
                title={event.title}
                category={event.category}
                copy={event.isDemo}
                className="aspect-[10/3] w-full max-md:hidden"
              />
              <div className="border-t-[3px] px-5 pt-4 pb-6" style={{ borderTopColor: ink.css.ink }}>
                <dl className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-4 text-sm">
                  <div>
                    <dt className="text-mute">Ticket</dt>
                    <dd className="mt-0.5 font-bold">{ticket.tierName}</dd>
                  </div>
                  <div>
                    <dt className="text-mute">Name</dt>
                    <dd className="mt-0.5 font-bold break-words">{ticket.buyerName}</dd>
                  </div>
                </dl>
                <div className="mt-5 border-t border-dashed border-line-2 pt-5">
                  <RotatingQr
                    viewKey={ticket.viewKey}
                    initial={initial}
                    checkedIn={checkedIn}
                    scanCode={event.isDemo}
                    scannerHref={event.isDemo ? `/organizer/events/${event.id}/scan` : undefined}
                    picture={{
                      title: event.title,
                      when: cardDate(event.startsAt, null),
                      where: `${event.venue}, ${event.area}`,
                      tierName: ticket.tierName,
                      buyerName: ticket.buyerName,
                      code: ticket.code,
                      ink: ink.ink,
                    }}
                  />
                </div>
              </div>
            </article>

            <div className="space-y-6">
              <TicketNav viewKey={ticket.viewKey} />
              {/* Follows the QR: a check-in or an undo at the door shows here without a reload. */}
              <DoorPanel
                atTheDoor={
                  <section>
                    <h2 className="stretch-display text-lg font-extrabold">At the door</h2>
                    <ol className="mt-3 space-y-2 text-pretty text-ink-2">
                      <li>Open this page on your phone and turn the brightness up.</li>
                      <li>Show the QR code: the door scans it. The ticket code under it is for help with your order.</li>
                      <li>
                        {admits
                          ? `One scan lets your group of ${admits} in together, so arrive as one party.`
                          : "One scan lets one person in, so each guest needs their own ticket."}
                      </li>
                    </ol>
                  </section>
                }
              />
              {event.isSeed && <p className="text-sm text-pretty text-mute">{SEED_TICKET_NOTE}</p>}
              {event.isDemo && (
                <div className="flex flex-col items-start gap-2 text-sm text-mute">
                  <PrivateBadge />
                  <p className="text-pretty">
                    This is a demo event in your sandbox. It is deleted after {LIMITS.sandboxTtlHours} hours.
                  </p>
                </div>
              )}
              <p className="text-sm">
                <Link
                  href={`/events/${event.slug}`}
                  className="font-semibold underline decoration-ink/35 underline-offset-3 hover:decoration-current"
                >
                  See the event page
                </Link>
              </p>
            </div>
          </div>
        </TicketDoorState>
      </main>
    </>
  );
}
