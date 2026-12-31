import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";

import { BackLink } from "@/app/organizer/BackLink";
import { SoldBar } from "@/app/organizer/SoldBar";
import { searchHref } from "@/app/search/samples";
import { Badge, PrivateBadge } from "@/components/Badge";
import { buttonClass } from "@/components/Button";
import { MetaLine } from "@/components/EventHero";
import { Field } from "@/components/Field";
import { SiteHeader } from "@/components/SiteHeader";
import { inkFor } from "@/lib/category-ink";
import { formatAmount, formatNaira } from "@/lib/format";
import { vibeQuery } from "@/lib/vibe-query";
import { organizerEvent } from "@/server/organizer";
import { getSession } from "@/server/sandbox";

/** The visitor's own event, or nothing: another sandbox's id reads as not found. */
const loadEvent = cache(async (id: string) => {
  const session = getSession(await cookies());
  return session ? organizerEvent(session, id) : null;
});

export async function generateMetadata({ params }: PageProps<"/organizer/events/[id]">): Promise<Metadata> {
  const event = await loadEvent((await params).id);
  return { title: event ? `${event.title}: sales` : "Event", robots: { index: false } };
}

const cell = "px-3 py-3 first:pl-0 last:pr-0";

export default async function OrganizerEventPage({ params }: PageProps<"/organizer/events/[id]">) {
  const event = await loadEvent((await params).id);
  if (!event) notFound();
  const ink = inkFor(event.category);
  const { checkedIn, sold } = event.checkIns;

  return (
    <>
      <Field>
        <SiteHeader current="organizer-section" />
        <div className="page pt-7 pb-9 md:pt-8 md:pb-11">
          <BackLink href="/organizer">Your events</BackLink>
          <h1 className="stretch-display mt-4 text-xl font-extrabold tracking-[-0.025em] text-balance lg:text-2xl">
            {event.title}
          </h1>
          <div className="mt-3">
            <MetaLine {...event} />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <PrivateBadge onNight />
            {event.status === "draft" && <Badge tone="porcelain">Draft</Badge>}
          </div>
          <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-4">
            <Link href={`/organizer/events/${event.id}/scan`} className={buttonClass("primary", "lg")}>
              Scan door
            </Link>
            <Link href={`/events/${event.slug}`} className={buttonClass("outline-night")}>
              See the event page
            </Link>
            <Link
              href={searchHref(vibeQuery(event))}
              className="text-sm font-semibold text-porcelain underline decoration-porcelain/40 underline-offset-3 hover:decoration-current"
            >
              Find it with AI search
            </Link>
            <Link
              href={`/organizer/events/${event.id}/edit`}
              className="text-sm font-semibold text-porcelain underline decoration-porcelain/40 underline-offset-3 hover:decoration-current"
            >
              Edit event
            </Link>
          </div>
        </div>
      </Field>

      <main id="main" className="page pt-8 pb-16 lg:pt-10">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-14">
          <section aria-labelledby="sales-heading">
            <h2 id="sales-heading" className="stretch-display text-lg font-extrabold tracking-[-0.02em]">
              Ticket sales
            </h2>
            <table className="mt-4 w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-line-2 text-xs font-bold text-mute">
                  <th scope="col" className={`${cell} py-2`}>Ticket</th>
                  <th scope="col" className={`${cell} py-2 max-sm:hidden`}>Price</th>
                  <th scope="col" className={`${cell} w-[38%] py-2`}>Sold</th>
                  <th scope="col" className={`${cell} py-2 text-right`}>Revenue</th>
                </tr>
              </thead>
              <tbody>
                {event.tiers.map((tier) => (
                  <tr key={tier.id} className="border-b border-line">
                    <th scope="row" className={`${cell} font-semibold`}>
                      {tier.name}
                      <span className="num block text-sm font-normal text-mute sm:hidden">
                        {formatNaira(tier.priceKobo)}
                      </span>
                    </th>
                    <td className={`${cell} num max-sm:hidden`}>{formatNaira(tier.priceKobo)}</td>
                    <td className={cell}>
                      <span className="num font-semibold">
                        {tier.sold} <span className="font-normal text-mute">/ {tier.capacity}</span>
                      </span>
                      <SoldBar part={tier.sold} whole={tier.capacity} ink={ink.css.ink} className="mt-1.5" />
                    </td>
                    <td className={`${cell} num text-right font-semibold`}>{formatAmount(tier.revenueKobo)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-extrabold">
                  <th scope="row" className={cell}>Total</th>
                  <td className={`${cell} max-sm:hidden`} />
                  <td className={`${cell} num`}>
                    {event.sold} <span className="font-semibold text-mute">/ {event.capacity}</span>
                  </td>
                  <td className={`${cell} num stretch-title text-right text-md`}>{formatAmount(event.revenueKobo)}</td>
                </tr>
              </tfoot>
            </table>
            <p className="mt-3 text-sm text-mute">
              Paid tickets only. A ticket held at checkout counts once it&rsquo;s paid for.
            </p>
          </section>

          <section aria-labelledby="door-heading" className="lg:border-l lg:border-line lg:pl-10">
            <h2 id="door-heading" className="stretch-display text-lg font-extrabold tracking-[-0.02em]">
              At the door
            </h2>
            <p className="num stretch-title mt-3 text-2xl leading-none font-extrabold">
              {checkedIn}
              <span className="text-[1.75rem] font-bold text-mute"> / {sold}</span>
            </p>
            <p className="num mt-1.5 text-sm font-semibold text-ink-2">checked in · {sold.toLocaleString("en-NG")} sold</p>
            <SoldBar part={checkedIn} whole={sold} ink={ink.css.ink} className="mt-3" />
            <p className="mt-4 text-sm text-ink-2">
              {sold > 0 ? (
                "Copied events come with made-up guests, none of them in yet: the doors haven't opened. Tickets you buy and scan count here too."
              ) : (
                <>
                  Nobody has a ticket yet.{" "}
                  <Link href={`/events/${event.slug}`} className="font-semibold text-ink underline decoration-ink/35 underline-offset-3 hover:decoration-current">
                    Get one on the event page
                  </Link>
                  , then scan it here.
                </>
              )}
            </p>
          </section>
        </div>
      </main>
    </>
  );
}
