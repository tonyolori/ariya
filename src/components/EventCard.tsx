import Link from "next/link";

import { PrivateBadge, SellingFast } from "@/components/Badge";
import { CheckIcon } from "@/components/icons";
import { PosterCover } from "@/components/PosterArt";
import { inkFor } from "@/lib/category-ink";
import { cardDate } from "@/lib/display-date";
import { formatNaira } from "@/lib/format";
import type { PosterVariant } from "@/lib/poster-variant";

export type EventCardData = {
  slug: string;
  title: string;
  venue: string;
  area: string;
  category: string;
  /** A Date on the server; an ISO string once it has crossed JSON. */
  startsAt: Date | string;
  /** Null when nothing is left to buy. */
  minPriceKobo: number | null;
  soldOut: boolean;
  ownedBySandbox: boolean;
  /** Only known for catalogue reads; search hits leave it out. */
  fewLeft?: boolean;
};

/** "from ₦8,000", "Free" or "Sold out", with tabular figures. */
export function CardPrice({ event }: { event: EventCardData }) {
  if (event.soldOut || event.minPriceKobo === null) {
    return <span className="text-sm font-bold whitespace-nowrap text-scarlet-text">Sold out</span>;
  }
  return (
    <span className="num text-base font-bold whitespace-nowrap">
      {event.minPriceKobo > 0 && <small className="mr-[0.1875rem] text-xs font-semibold text-mute">from</small>}
      {formatNaira(event.minPriceKobo)}
    </span>
  );
}

/**
 * An event in the catalogue: drawn cover, a top rule in its line's ink, date, title, venue and
 * price, and the one-line reason when a search found it. The title link covers the whole card.
 */
export function EventCard({
  event,
  reason,
  look,
  headingLevel: Heading = "h3",
}: {
  event: EventCardData;
  reason?: string;
  /** The cover's look, from `spreadVariants` over the list the card sits in. */
  look?: PosterVariant;
  headingLevel?: "h2" | "h3";
}) {
  const ink = inkFor(event.category);
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-card border border-line bg-white transition-colors duration-150 hover:border-line-2 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-cobalt-text">
      <div className="relative h-[7.5rem]">
        <PosterCover
          title={event.title}
          category={event.category}
          copy={event.ownedBySandbox}
          look={look}
          className="h-full w-full"
        />
      </div>
      <div className="flex flex-1 flex-col border-t-[3px] px-4 pb-4 pt-3.5" style={{ borderTopColor: ink.ink }}>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          <p className="num text-sm font-bold tracking-[0.01em]" style={{ color: ink.text }}>
            {cardDate(event.startsAt)}
          </p>
          {(event.fewLeft || event.ownedBySandbox) && (
            <span className="flex items-center gap-3">
              {event.fewLeft && <SellingFast />}
              {event.ownedBySandbox && <PrivateBadge />}
            </span>
          )}
        </div>
        <Heading className="stretch-title mt-1 line-clamp-2 min-h-11 text-md font-bold tracking-[-0.005em] text-balance">
          <Link
            href={`/events/${event.slug}`}
            className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none group-hover:underline group-hover:decoration-ink/30 group-hover:underline-offset-3"
          >
            {event.title}
          </Link>
        </Heading>
        <div className="mt-1.5 flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate text-sm text-mute">
            {event.venue}, {event.area}
          </span>
          <CardPrice event={event} />
        </div>
        {reason && (
          <p className="mt-3 flex items-start gap-2 border-t border-line pt-3 text-sm text-ink-2">
            <CheckIcon size={14} className="mt-0.5 shrink-0 text-ink" />
            <span>
              <span className="sr-only">Why it fits: </span>
              {reason}
            </span>
          </p>
        )}
      </div>
    </article>
  );
}

/** One column on a phone, two on a tablet, the sketch's three at desktop. */
export function EventGrid({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <section aria-label={label}>
      <div className="grid gap-4 sm:grid-cols-2 md:gap-6 lg:grid-cols-3">{children}</div>
    </section>
  );
}
