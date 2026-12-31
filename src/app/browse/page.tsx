import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";

import { SearchBox } from "@/app/search/SearchBox";
import { buttonClass } from "@/components/Button";
import { CategoryNav } from "@/components/CategoryNav";
import { EventCard, EventGrid } from "@/components/EventCard";
import { Field } from "@/components/Field";
import { SiteHeader } from "@/components/SiteHeader";
import { labelFor } from "@/lib/category-ink";
import { AREAS, CATEGORIES, type Area, type Category } from "@/lib/constants";
import { DAY_PRESETS, isDayPreset, lagosDateRange, presetRange, type DayPreset } from "@/lib/day-presets";
import { shortDay } from "@/lib/display-date";
import { upcomingEvents } from "@/server/catalog";
import { getViewer } from "@/server/sandbox";

export const metadata: Metadata = { title: "Browse events" };

const PAGE = 24;
/** The whole seed catalogue fits under this. */
const MAX_SHOWN = 150;

const pick = <T extends string>(value: unknown, allowed: readonly T[]): T | undefined =>
  typeof value === "string" && allowed.includes(value as T) ? (value as T) : undefined;

/** A day preset, or one Lagos date ("2027-01-08") for "the same night" links. */
type Day = { preset: DayPreset } | { on: string };

type BrowseState = { area?: Area; category?: Category; day?: Day; shown?: number };

function browseHref({ area, category, day, shown }: BrowseState): string {
  const params = new URLSearchParams();
  if (area) params.set("area", area);
  if (category) params.set("category", category);
  if (day) {
    if ("preset" in day) params.set("day", day.preset);
    else params.set("on", day.on);
  }
  if (shown) params.set("shown", String(shown));
  const query = params.toString();
  return query ? `/browse?${query}` : "/browse";
}

const DAY_WORDS: Record<DayPreset, string> = {
  tonight: "tonight",
  tomorrow: "tomorrow",
  this_weekend: "this weekend",
  week: "in the next 7 days",
};

function dayWords(day: Day | undefined, range: { from: Date } | null): string {
  if (!day || !range) return "";
  return "preset" in day ? ` ${DAY_WORDS[day.preset]}` : ` on ${shortDay(range.from)}`;
}

function heading(area?: Area, category?: Category, when = ""): string {
  const what = category ? labelFor(category) : "What's on";
  if (area) return category ? `${what} in ${area}${when}` : `What's on in ${area}${when}`;
  return category ? `${what} in Lagos${when}` : `What's on in Lagos${when}`;
}

/** Every upcoming event the visitor may see, by area and category, rendered on the server. */
export default async function Browse({ searchParams }: PageProps<"/browse">) {
  const params = await searchParams;
  const area = pick(params.area, AREAS);
  const category = pick(params.category, CATEGORIES);
  const now = new Date();
  const onDate = lagosDateRange(params.on);
  const { day, range }: { day?: Day; range: { from: Date; to: Date } | null } = isDayPreset(params.day)
    ? { day: { preset: params.day }, range: presetRange(params.day, now) }
    : onDate
      ? { day: { on: params.on as string }, range: onDate }
      : { range: null };
  const viewer = getViewer(await cookies());
  const asked = Number(params.shown);
  const shown = Number.isInteger(asked) ? Math.min(Math.max(asked, PAGE), MAX_SHOWN) : PAGE;
  // One extra row says whether there is more to show.
  const found = await upcomingEvents(
    viewer,
    { area, category, limit: shown + 1, from: range?.from, to: range?.to },
    now,
  );
  const more = found.length > shown;
  const events = found.slice(0, shown);

  const areaPill =
    "flex h-9 shrink-0 items-center whitespace-nowrap rounded-pill border px-3.5 text-sm font-semibold transition-colors duration-150";
  const count = more
    ? `The next ${events.length} events, soonest first`
    : `${events.length} upcoming ${events.length === 1 ? "event" : "events"}, soonest first`;

  return (
    <>
      <Field>
        <SiteHeader search={<SearchBox />} />
        <div className="page pt-8 pb-6 md:pt-10">
          <h1 className="stretch-display text-xl font-extrabold tracking-[-0.025em] lg:text-2xl">
            {heading(area, category, dayWords(day, range))}
          </h1>
          <p className="num mt-2 text-md text-porcelain-2" aria-live="polite">
            {count}
          </p>
          <nav aria-label="Areas" className="scroll-row -mx-5 mt-5 px-5 py-1 md:mx-0 md:-ml-1 md:px-1">
            <ul className="flex gap-2 md:flex-wrap">
              <li>
                <Link
                  href={browseHref({ category, day })}
                  aria-current={area ? undefined : "page"}
                  className={`${areaPill} ${area ? "border-porcelain/25 text-porcelain-2 hover:border-porcelain hover:text-porcelain" : "border-porcelain bg-porcelain text-night"}`}
                >
                  All of Lagos
                </Link>
              </li>
              {AREAS.map((name) => (
                <li key={name}>
                  <Link
                    href={browseHref({ area: name, category, day })}
                    aria-current={area === name ? "page" : undefined}
                    className={`${areaPill} ${area === name ? "border-porcelain bg-porcelain text-night" : "border-porcelain/25 text-porcelain-2 hover:border-porcelain hover:text-porcelain"}`}
                  >
                    {name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Days" className="scroll-row -mx-5 mt-2 px-5 py-1 md:mx-0 md:-ml-1 md:px-1">
            <ul className="flex gap-2 md:flex-wrap">
              {[{ id: undefined, label: "Any day" }, ...DAY_PRESETS].map(({ id, label }) => {
                const current = id ? day && "preset" in day && day.preset === id : !day;
                return (
                  <li key={label}>
                    <Link
                      href={browseHref({ area, category, day: id ? { preset: id } : undefined })}
                      aria-current={current ? "page" : undefined}
                      className={`${areaPill} ${current ? "border-porcelain bg-porcelain text-night" : "border-porcelain/25 text-porcelain-2 hover:border-porcelain hover:text-porcelain"}`}
                    >
                      {label}
                    </Link>
                  </li>
                );
              })}
              {day && "on" in day && range && (
                <li>
                  <span aria-current="page" className={`${areaPill} border-porcelain bg-porcelain text-night`}>
                    {shortDay(range.from)}
                  </span>
                </li>
              )}
            </ul>
          </nav>
        </div>
      </Field>

      <main id="main" className="page pb-16">
        <div className="mt-5 border-b border-line pb-5">
          <CategoryNav current={category ?? "all"} href={(next) => browseHref({ area, category: next, day })} />
        </div>
        <div className="mt-6">
          {events.length ? (
            <EventGrid label="Events">
              {events.map((event) => (
                <EventCard key={event.id} event={event} headingLevel="h2" />
              ))}
            </EventGrid>
          ) : null}
          {events.length > 0 && more && (
            <div className="mt-8 flex justify-center">
              <Link
                href={browseHref({ area, category, day, shown: shown + PAGE })}
                scroll={false}
                className={buttonClass("outline", "lg")}
              >
                Show {PAGE} more
              </Link>
            </div>
          )}
          {events.length ? null : (
            <div className="rounded-card border border-dashed border-line-2 px-5 py-8">
              <p className="text-md font-semibold">
                Nothing coming up{category && ` for ${labelFor(category).toLowerCase()}`}
                {area && ` in ${area}`}
                {day ? dayWords(day, range) : " yet"}.
              </p>
              <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold">
                {day && (
                  <li>
                    <Link href={browseHref({ area, category })} className="underline decoration-ink/35 underline-offset-3 hover:decoration-current">
                      Any day
                    </Link>
                  </li>
                )}
                {category && (
                  <li>
                    <Link href={browseHref({ category })} className="underline decoration-ink/35 underline-offset-3 hover:decoration-current">
                      All {labelFor(category).toLowerCase()} in Lagos
                    </Link>
                  </li>
                )}
                {area && (
                  <li>
                    <Link href={browseHref({ area })} className="underline decoration-ink/35 underline-offset-3 hover:decoration-current">
                      Everything in {area}
                    </Link>
                  </li>
                )}
                <li>
                  <Link href="/" className="underline decoration-ink/35 underline-offset-3 hover:decoration-current">
                    Describe what you want instead
                  </Link>
                </li>
              </ul>
            </div>
          )}
        </div>
      </main>
    </>
  );
}
