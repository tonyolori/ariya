import { cookies } from "next/headers";

import { SearchBox } from "@/app/search/SearchBox";
import { SampleList, SearchResults } from "@/app/search/SearchResults";
import { CategoryNav } from "@/components/CategoryNav";
import { EventHero } from "@/components/EventHero";
import { Field } from "@/components/Field";
import { SiteHeader } from "@/components/SiteHeader";
import { UpcomingSection } from "@/components/UpcomingSection";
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
        {/* With results to read on a phone, the featured event steps aside. */}
        {featured && <EventHero event={featured} label="Featured event" hideOnPhone={Boolean(query)} />}
      </Field>

      <main id="main" className="page pb-16">
        <div className="mt-5 border-b border-line pb-5">
          <CategoryNav href={(category) => (category ? `/browse?category=${category}` : "/browse")} />
        </div>

        {query ? (
          <SearchResults key={query} query={query} upcoming={spare} />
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

        {!query && <UpcomingSection events={upcomingExcept(spare, [], UPCOMING_ON_HOME)} />}
      </main>
    </>
  );
}
