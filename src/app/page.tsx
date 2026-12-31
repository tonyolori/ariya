import { cookies } from "next/headers";
import Link from "next/link";

import { SearchBox } from "@/app/search/SearchBox";
import { SampleList, SearchResults } from "@/app/search/SearchResults";
import { CategoryNav } from "@/components/CategoryNav";
import { EventHero } from "@/components/EventHero";
import { Field } from "@/components/Field";
import { SiteHeader } from "@/components/SiteHeader";
import { UpcomingSection } from "@/components/UpcomingSection";
import { cardDate } from "@/lib/display-date";
import { UPCOMING_ON_HOME, upcomingExcept } from "@/lib/upcoming";
import { featuredEvent, upcomingEvents } from "@/server/catalog";
import { getViewer } from "@/server/sandbox";
import { RESULT_LIMIT } from "@/server/search/search";

const MAX_QUERY_LENGTH = 200;

/** Search and upcoming events. A query in `?q=` is searched on arrival, so results can be shared. */
export default async function Home({ searchParams }: PageProps<"/">) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.trim().slice(0, MAX_QUERY_LENGTH) : "";
  const viewer = getViewer(await cookies());
  // Enough spare events to fill the grid once the featured event and every hit are left out.
  const [featured, upcoming] = await Promise.all([
    featuredEvent(viewer),
    upcomingEvents(viewer, { limit: UPCOMING_ON_HOME + RESULT_LIMIT + 1 }),
  ]);
  const spare = upcomingExcept(upcoming, featured ? [featured.id] : [], UPCOMING_ON_HOME + RESULT_LIMIT);

  return (
    <>
      <Field>
        <SiteHeader search={<SearchBox key={query} initialQuery={query} />} searchOpen />
        {query ? (
          // With an answer to read, the featured event shrinks to one line, and steps aside on a phone.
          featured && <FeaturedLine event={featured} />
        ) : (
          <>
            {/* The product first: what to ask, right under the search, before any one event. */}
            <section aria-labelledby="ask-heading" className="page pt-6 pb-2 md:pt-8">
              <h1 id="ask-heading" className="stretch-display text-xl font-extrabold tracking-[-0.025em] text-balance">
                Tell Ariya the night you want.
              </h1>
              <p className="mt-2 max-w-[60ch] text-md text-pretty text-porcelain-2">
                Type it the way you&rsquo;d tell a friend. Ariya picks out the area, the day, the budget and
                the vibe, shows you what it understood, and finds events that fit.
              </p>
              <div className="mt-4">
                <SampleList label="Try asking" onNight limit={2} />
              </div>
            </section>
            {featured && <EventHero event={featured} label="Featured event" />}
          </>
        )}
      </Field>

      <main id="main" className="page pb-16">
        {query ? (
          <SearchResults key={query} query={query} upcoming={spare} />
        ) : (
          <>
            {/* Categories browse every event; with a sentence on screen they'd throw it away, so they wait. */}
            <div className="mt-5 border-b border-line pb-5">
              <CategoryNav href={(category) => (category ? `/browse?category=${category}` : "/browse")} />
            </div>
            <UpcomingSection events={upcomingExcept(spare, [], UPCOMING_ON_HOME)} />
          </>
        )}
      </main>
    </>
  );
}

/** The featured event as one line above the results, at md and up. */
function FeaturedLine({ event }: { event: NonNullable<Awaited<ReturnType<typeof featuredEvent>>> }) {
  return (
    <div className="page max-md:hidden">
      <p className="num flex items-center gap-2 pt-1 pb-4 text-sm text-porcelain-2">
        <span className="font-bold text-porcelain-3">Featured</span>
        <Link
          href={`/events/${event.slug}`}
          className="truncate font-semibold text-porcelain underline decoration-porcelain/35 underline-offset-3 hover:decoration-current"
        >
          {event.title}
        </Link>
        <span aria-hidden="true">·</span>
        <span className="shrink-0">{cardDate(event.startsAt)}</span>
        <span aria-hidden="true">·</span>
        <span className="shrink-0">{event.area}</span>
      </p>
    </div>
  );
}
