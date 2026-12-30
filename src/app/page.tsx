import Link from "next/link";
import { cookies } from "next/headers";

import { SearchBox } from "@/app/search/SearchBox";
import { SampleList, SearchResults } from "@/app/search/SearchResults";
import { CategoryNav } from "@/components/CategoryNav";
import { EventCard, EventGrid } from "@/components/EventCard";
import { EventHero } from "@/components/EventHero";
import { Field } from "@/components/Field";
import { Notice } from "@/components/Notice";
import { SiteHeader } from "@/components/SiteHeader";
import { featuredEvent, upcomingEvents } from "@/server/catalog";
import { getViewer } from "@/server/sandbox";

const UPCOMING_ON_HOME = 9;
const MAX_QUERY_LENGTH = 200;

/** Search and upcoming events. A query in `?q=` is searched on arrival, so results can be shared. */
export default async function Home({ searchParams }: PageProps<"/">) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.trim().slice(0, MAX_QUERY_LENGTH) : "";
  const viewer = getViewer(await cookies());
  const [featured, upcoming] = await Promise.all([
    featuredEvent(viewer),
    upcomingEvents(viewer, { limit: UPCOMING_ON_HOME }),
  ]);

  return (
    <>
      <Field>
        <SiteHeader search={<SearchBox key={query} initialQuery={query} />} searchOpen />
        {/* With results to read on a phone, the featured event steps aside. */}
        {featured && <EventHero event={featured} label="Featured event" hideOnPhone={Boolean(query)} />}
      </Field>

      <main id="main" className="page pb-16">
        <div className="mt-5 border-b border-line pb-5">
          <CategoryNav href={(category) => (category ? `/browse?category=${category}` : "/browse")} />
        </div>

        {query ? (
          <SearchResults key={query} query={query} />
        ) : (
          <section aria-labelledby="ask-heading" className="mt-8 max-w-[52rem]">
            <h1 id="ask-heading" className="stretch-display text-xl font-extrabold tracking-[-0.025em] text-balance">
              Tell Ariya the night you want.
            </h1>
            <p className="mt-3 max-w-[60ch] text-md text-ink-2">
              Type it the way you&rsquo;d tell a friend. Ariya picks out the area, the day, the
              budget and the vibe, shows you what it understood, and finds events that fit.
            </p>
            <div className="mt-5">
              <SampleList label="Try asking" />
            </div>
          </section>
        )}

        <section aria-labelledby="upcoming-heading" className="mt-14">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="upcoming-heading" className="stretch-display text-lg font-extrabold tracking-[-0.02em]">
              Coming up in Lagos
            </h2>
            <Link
              href="/browse"
              className="text-sm font-semibold whitespace-nowrap underline decoration-ink/35 underline-offset-3 hover:decoration-current"
            >
              Browse all events
            </Link>
          </div>
          <div className="mt-4">
            {upcoming.length ? (
              <EventGrid label="Upcoming events">
                {upcoming.map((event) => (
                  <EventCard key={event.id} event={event} />
                ))}
              </EventGrid>
            ) : (
              <Notice title="Nothing is on sale right now.">
                New events land every day. Check back soon, or try the organizer demo to list one.
              </Notice>
            )}
          </div>
        </section>
      </main>
    </>
  );
}
