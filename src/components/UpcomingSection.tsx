import Link from "next/link";

import { EventCard, EventGrid, type EventCardData } from "@/components/EventCard";
import { Notice } from "@/components/Notice";
import { spreadVariants } from "@/lib/poster-variant";

/** "Coming up in Lagos": the home page's grid of soonest events, below any search. */
export function UpcomingSection({ events }: { events: (EventCardData & { id: string })[] }) {
  const looks = spreadVariants(events.map((event) => ({ ...event, copy: event.ownedBySandbox })));
  return (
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
        {events.length ? (
          <EventGrid label="Upcoming events">
            {events.map((event, index) => (
              <EventCard key={event.id} event={event} look={looks[index]} />
            ))}
          </EventGrid>
        ) : (
          <Notice title="Nothing else is on sale right now.">
            New events land every day. Check back soon, or try the organizer demo to list one.
          </Notice>
        )}
      </div>
    </section>
  );
}
