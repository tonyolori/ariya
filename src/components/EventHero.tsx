import Link from "next/link";

import { PrivateBadge, SellingFast } from "@/components/Badge";
import { buttonClass } from "@/components/Button";
import { EventPhoto } from "@/components/EventPhoto";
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

/** The hero photo fades into the field on every side, most of all on the left under the title. */
const HERO_FADE =
  "linear-gradient(to right, transparent, black 38%, black 88%, transparent), linear-gradient(to bottom, transparent, black 16%, black 70%, transparent)";

type HeroEvent = Pick<
  EventSummary,
  "slug" | "title" | "category" | "area" | "venue" | "startsAt" | "minPriceKobo" | "fewLeft" | "ownedBySandbox"
>;

/**
 * An event on the midnight field: title left, its photo to the right, fading into the field. The home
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
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 hidden w-[62%] motion-safe:animate-poster-in xl:block"
        style={{ maskImage: HERO_FADE, WebkitMaskImage: HERO_FADE, maskComposite: "intersect", WebkitMaskComposite: "source-in" }}
      >
        <EventPhoto
          title={event.title}
          category={event.category}
          copy={event.ownedBySandbox}
          className="h-full w-full"
          sizes="62vw"
          priority
        />
      </div>
      <div className="grid gap-6 py-6 md:grid-cols-[1fr_minmax(0,24rem)] md:items-center md:py-8 xl:block xl:h-[23rem] xl:py-0">
        <EventPhoto
          title={event.title}
          category={event.category}
          copy={event.ownedBySandbox}
          className="aspect-[16/9] w-full rounded-card shadow-[0_24px_48px_-24px_rgb(0_0_0/0.7)] ring-1 ring-porcelain/10 motion-safe:animate-poster-in md:order-last xl:hidden"
          sizes="(min-width: 768px) 24rem, 100vw"
          priority
        />
        <div className="relative flex h-full flex-col xl:max-w-[min(38.75rem,46%)] xl:pt-[2.375rem] xl:pb-10">
          <Heading className="rise stretch-display text-xl font-extrabold tracking-[-0.025em] text-balance lg:text-2xl">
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
          <div className="rise mt-4 [--step:1]">
            <MetaLine {...event} />
          </div>
          {(event.fewLeft || event.ownedBySandbox) && (
            <div className="rise mt-4 flex flex-wrap gap-2 [--step:2]">
              {event.fewLeft && <SellingFast onNight />}
              {event.ownedBySandbox && <PrivateBadge onNight />}
            </div>
          )}
          <div className="rise mt-6 flex items-center gap-6 [--step:3] xl:mt-auto">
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
