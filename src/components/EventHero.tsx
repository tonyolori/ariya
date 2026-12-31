import Link from "next/link";

import { PrivateBadge, SellingFast } from "@/components/Badge";
import { buttonClass } from "@/components/Button";
import { PosterCover, PosterHero } from "@/components/PosterArt";
import { inkFor } from "@/lib/category-ink";
import { lagosDateParts, shortDay } from "@/lib/display-date";
import { formatNaira } from "@/lib/format";
import type { EventSummary } from "@/server/catalog";

/** "Sat 2 Jan · 20:00 · The Indigo Loft, Victoria Island", the date in its line's light ink. */
export function MetaLine({
  startsAt,
  venue,
  area,
  category,
}: Pick<EventSummary, "startsAt" | "venue" | "area" | "category">) {
  const dot = <span className="px-2 text-porcelain-3" aria-hidden="true">·</span>;
  return (
    <p className="num text-base text-porcelain md:text-md">
      <span className="font-bold" style={{ color: inkFor(category).css.light }}>
        {shortDay(startsAt)}
      </span>
      {dot}
      {lagosDateParts(startsAt).time}
      <span className="max-md:hidden">{dot}</span>
      <span className="max-md:block max-md:pt-0.5">
        {venue}, {area}
      </span>
    </p>
  );
}

type HeroEvent = Pick<
  EventSummary,
  "slug" | "title" | "category" | "area" | "venue" | "startsAt" | "minPriceKobo" | "fewLeft" | "ownedBySandbox"
>;

/**
 * An event on the midnight field: title left, the drawn poster full-bleed to the right. The home
 * page features one (h2, title links to it); the event page opens on its own (h1, CTA to checkout).
 */
export function EventHero({
  event,
  label,
  headingLevel: Heading = "h2",
  ctaHref,
  linkTitle = true,
  hideOnPhone = false,
}: {
  event: HeroEvent;
  label: string;
  headingLevel?: "h1" | "h2";
  ctaHref?: string;
  linkTitle?: boolean;
  hideOnPhone?: boolean;
}) {
  const href = ctaHref ?? `/events/${event.slug}`;
  const soldOut = event.minPriceKobo === null;
  return (
    <section aria-label={label} className={`page relative ${hideOnPhone ? "max-md:hidden" : ""}`}>
      <PosterHero
        title={event.title}
        category={event.category}
        area={event.area}
        copy={event.ownedBySandbox}
        className="pointer-events-none absolute top-0 right-[-4.75rem] hidden h-[21rem] w-[84rem] xl:block"
      />
      <div className="grid gap-6 py-6 md:grid-cols-[1fr_minmax(0,22rem)] md:items-center md:py-8 xl:block xl:h-[21rem] xl:py-0">
        <PosterCover
          title={event.title}
          category={event.category}
          copy={event.ownedBySandbox}
          className="aspect-[10/3] w-full rounded-card md:order-last xl:hidden"
        />
        <div className="relative flex h-full flex-col xl:max-w-[min(38.75rem,46%)] xl:pt-[2.375rem] xl:pb-10">
          <Heading className="stretch-display text-xl font-extrabold tracking-[-0.025em] text-balance lg:text-2xl">
            {linkTitle ? (
              <Link
                href={`/events/${event.slug}`}
                className="hover:underline hover:decoration-porcelain/40 hover:underline-offset-4"
              >
                {event.title}
              </Link>
            ) : (
              event.title
            )}
          </Heading>
          <div className="mt-4">
            <MetaLine {...event} />
          </div>
          {(event.fewLeft || event.ownedBySandbox) && (
            <div className="mt-4 flex flex-wrap gap-2">
              {event.fewLeft && <SellingFast onNight />}
              {event.ownedBySandbox && <PrivateBadge onNight />}
            </div>
          )}
          <div className="mt-6 flex items-center gap-6 xl:mt-auto">
            {soldOut ? (
              <p className="stretch-title text-[1.625rem] font-extrabold text-scarlet-light">Sold out</p>
            ) : (
              <>
                <Link href={href} className={buttonClass("primary", "lg")}>
                  Get tickets
                </Link>
                <p className="text-sm text-porcelain-2">
                  {event.minPriceKobo === 0 ? "Tickets are" : "Tickets from"}
                  <b className="num stretch-title block text-[1.625rem] leading-[1.15] font-extrabold text-porcelain">
                    {formatNaira(event.minPriceKobo!)}
                  </b>
                </p>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
