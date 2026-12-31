import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";

import { Checkout } from "@/app/events/[slug]/Checkout";
import { SearchBox } from "@/app/search/SearchBox";
import { EventHero } from "@/components/EventHero";
import { Field } from "@/components/Field";
import { SiteHeader } from "@/components/SiteHeader";
import { inkFor, labelFor } from "@/lib/category-ink";
import { lagosDateKey } from "@/lib/day-presets";
import { longDate, timeRange } from "@/lib/display-date";
import { eventBySlug } from "@/server/catalog";
import { paymentTestMode, TEST_CARD } from "@/server/payments/test-mode";
import { getViewer } from "@/server/sandbox";

/** One read per request, shared by the metadata and the page. Hidden events do not exist. */
const loadEvent = cache(async (slug: string) => eventBySlug(slug, getViewer(await cookies())));

export async function generateMetadata({ params }: PageProps<"/events/[slug]">): Promise<Metadata> {
  const event = await loadEvent((await params).slug);
  return event ? { title: event.title, description: event.description.slice(0, 160) } : {};
}

export default async function EventPage({ params }: PageProps<"/events/[slug]">) {
  const event = await loadEvent((await params).slug);
  if (!event) notFound();
  const ink = inkFor(event.category);

  return (
    <>
      <Field>
        <SiteHeader search={<SearchBox />} />
        <EventHero
          event={event}
          label="Event"
          headingLevel="h1"
          ctaHref="#tickets"
          linkTitle={false}
        />
      </Field>

      <main id="main" className="page pt-8 pb-16 lg:pt-10">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-14">
          <aside id="tickets" aria-label="Get tickets" className="scroll-mt-6 lg:col-start-2 lg:row-start-1">
            <div className="lg:sticky lg:top-6">
              <Checkout
                tiers={event.tiers}
                testCard={paymentTestMode() ? TEST_CARD : null}
                sameNightHref={`/browse?on=${lagosDateKey(event.startsAt)}`}
              />
            </div>
          </aside>

          <div className="lg:col-start-1 lg:row-start-1">
            <section aria-labelledby="when-heading">
              <h2 id="when-heading" className="stretch-display text-lg font-extrabold tracking-[-0.02em]">
                When and where
              </h2>
              <dl className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-4 border-y border-line py-5 sm:grid-cols-2">
                <div>
                  <dt className="text-sm text-mute">Date</dt>
                  <dd className="mt-0.5 font-semibold">{longDate(event.startsAt)}</dd>
                </div>
                <div>
                  <dt className="text-sm text-mute">Time, Lagos</dt>
                  <dd className="num mt-0.5 font-semibold">{timeRange(event.startsAt, event.endsAt)}</dd>
                </div>
                <div>
                  <dt className="text-sm text-mute">Venue</dt>
                  <dd className="mt-0.5 font-semibold">{event.venue}</dd>
                </div>
                <div>
                  <dt className="text-sm text-mute">Area</dt>
                  <dd className="mt-0.5 font-semibold">{event.area}</dd>
                </div>
              </dl>
            </section>

            <section aria-labelledby="about-heading" className="mt-10">
              <h2 id="about-heading" className="stretch-display text-lg font-extrabold tracking-[-0.02em]">
                About this event
              </h2>
              <div className="mt-3 max-w-[65ch] space-y-3 text-md leading-[1.6] text-pretty text-ink-2">
                {event.description.split(/\n{2,}/).map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
              </div>
              <ul className="mt-5 flex flex-wrap gap-2" aria-label="Tags">
                <li className="flex h-8 items-center gap-2 rounded-pill border border-line-2 px-3 text-sm font-semibold text-ink-2">
                  <span className="size-2 rounded-full" style={{ background: ink.css.ink }} aria-hidden="true" />
                  {labelFor(event.category)}
                </li>
                {event.tags.map((tag) => (
                  <li key={tag} className="flex h-8 items-center rounded-pill border border-line-2 px-3 text-sm text-ink-2">
                    {tag}
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      </main>
    </>
  );
}
