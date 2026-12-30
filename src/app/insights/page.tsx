import type { Metadata } from "next";
import Link from "next/link";

import { SoldBar } from "@/app/organizer/SoldBar";
import { SearchBox } from "@/app/search/SearchBox";
import { buttonClass } from "@/components/Button";
import { Field } from "@/components/Field";
import { SiteHeader } from "@/components/SiteHeader";
import { inkFor, labelFor } from "@/lib/category-ink";
import { LIMITS } from "@/lib/constants";
import { getInsights, type Insights } from "@/server/insights";

export const metadata: Metadata = {
  title: "How search is doing",
  description: "How Ariya's plain-language search has done over the last 7 days, in aggregates only.",
};

// Fresh figures on every visit; the aggregate is one cheap query.
export const dynamic = "force-dynamic";

const DAYS = 7;
/** Below this, one search moves the figures a lot, and the page says so. */
const SMALL_WEEK = 20;
/** The night token itself, so the area bars follow the palette. */
const NIGHT = "var(--color-night)";

const count = new Intl.NumberFormat("en-NG");
const asOf = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Lagos",
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

const plural = (n: number, one: string, many: string) => `${count.format(n)} ${n === 1 ? one : many}`;

function percent(share: number): string {
  const rounded = Math.round(share * 100);
  if (share > 0 && rounded === 0) return "<1%";
  if (share < 1 && rounded === 100) return ">99%";
  return `${rounded}%`;
}

const link =
  "font-semibold text-ink underline decoration-ink/35 underline-offset-3 hover:decoration-current";

/** A null value has nothing to show yet: a dash on screen, words for a screen reader. */
type Figure = { label: string; value: string | null; unit?: string; note: string };

function figures({ searches, fallbackRate, p50Ms, p95Ms }: Insights): Figure[] {
  const none = searches === 0;
  return [
    {
      label: "Searches",
      value: count.format(searches),
      note: "Every search and filter change, from every visitor.",
    },
    {
      label: "Fell back to keywords",
      value: none ? null : percent(fallbackRate),
      note: none
        ? "No searches yet, so none has fallen back."
        : "The share answered by keyword search because the model could not be used.",
    },
    {
      label: "Typical answer (p50)",
      value: p50Ms === null ? null : count.format(p50Ms),
      unit: "ms",
      note: p50Ms === null ? "No searches to time yet." : "Half of searches are answered within this time.",
    },
    {
      label: "Slow answer (p95)",
      value: p95Ms === null ? null : count.format(p95Ms),
      unit: "ms",
      note: p95Ms === null ? "No searches to time yet." : "19 in 20 searches are answered within this time.",
    },
  ];
}

/** The departures board: four figures on one ruled row, two by two on a phone. */
function Board({ insights }: { insights: Insights }) {
  return (
    <dl className="grid grid-cols-2 gap-px border-y border-line bg-line lg:grid-cols-4">
      {figures(insights).map(({ label, value, unit, note }) => (
        <div
          key={label}
          className="flex flex-col bg-white py-5 pr-3 pl-4 max-lg:odd:pl-0 sm:pr-5 sm:pl-5 lg:py-7 lg:first:pl-0"
        >
          <dt className="text-sm font-semibold text-ink-2">{label}</dt>
          {/* Door-count steps: the figures outrank the page title. */}
          <dd className="num stretch-title mt-2 text-[2.5rem] leading-none font-extrabold tracking-[-0.025em] lg:text-[4rem]">
            {value === null ? (
              <>
                <span aria-hidden="true">—</span>
                <span className="sr-only">None yet</span>
              </>
            ) : (
              <>
                {value}
                {unit && (
                  <span className="ml-1 text-md font-bold tracking-normal text-ink-2 lg:ml-1.5 lg:text-lg">
                    {unit}
                  </span>
                )}
              </>
            )}
          </dd>
          <dd className="mt-2 max-w-[30ch] text-sm text-pretty text-mute">{note}</dd>
        </div>
      ))}
    </dl>
  );
}

type Ranked = { key: string; label: string; count: number; ink: string; dot?: string };

/** A ranked list drawn as a line: a station per place, a bar for each one's share of searches. */
function RankedLine({
  title,
  empty,
  rows,
  searches,
}: {
  title: string;
  empty: string;
  rows: Ranked[];
  searches: number;
}) {
  const id = `${title.toLowerCase().replaceAll(" ", "-")}-heading`;
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="stretch-display text-lg font-extrabold tracking-[-0.02em]">
        {title}
      </h2>
      <p className="mt-1 text-sm text-mute">
        Share of all {plural(searches, "search", "searches")} that named each one.
      </p>
      {rows.length ? (
        <ol className="mt-4 border-t border-line">
          {rows.map((row, index) => (
            <li
              key={row.key}
              className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2.5 border-b border-line py-3.5"
            >
              <span className="num grid size-7 place-items-center rounded-full border-[1.5px] border-night text-sm font-bold">
                <span className="sr-only">Number </span>
                {index + 1}
              </span>
              <span className="flex min-w-0 items-center gap-2 font-semibold">
                {row.dot && (
                  <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: row.dot }} />
                )}
                <span className="truncate">{row.label}</span>
              </span>
              <span className="num text-right text-sm text-mute">
                <span className="text-base font-bold text-ink">{count.format(row.count)}</span>{" "}
                {row.count === 1 ? "search" : "searches"} · {percent(row.count / searches)}
              </span>
              <SoldBar part={row.count} whole={searches} ink={row.ink} className="col-span-2 col-start-2" />
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-4 border-t border-line pt-4 text-ink-2">{empty}</p>
      )}
    </section>
  );
}

function QuietWeek() {
  return (
    <div className="max-w-[68ch] rounded-card border border-dashed border-line-2 px-5 py-8 md:px-8">
      <p className="text-md font-semibold">It&rsquo;s been a quiet week.</p>
      <p className="mt-1 max-w-[60ch] text-ink-2">
        Nobody has searched Ariya in the last {DAYS} days, so there is nothing to count yet. Ask for
        a night out in your own words and this page will have its first figure.
      </p>
      <Link href="/" className={`${buttonClass("outline")} mt-4`}>
        Try a search
      </Link>
    </div>
  );
}

const COUNTING = [
  `Each search is logged with the filters Ariya understood, whether smart or keyword search answered it, and how long it took. This page adds those up over the ${DAYS} days up to now.`,
  `Keyword search answers when the model is unavailable, slower than ${LIMITS.llmTimeoutMs / 1000} seconds, or over its hourly or daily limit, and the results say so.`,
  "Answer times are measured on the server, from the search arriving to its results being ready, so the network to your phone is not included.",
  "A search counts once for each area or category it named. Many name none, and some name more than one.",
  `The words people type are kept for ${LIMITS.searchTextRetentionDays} days to evaluate search, then deleted. They are never shown here or anywhere else on Ariya.`,
];

/** Public aggregates of the last week's searches. No query text ever reaches this page. */
export default async function InsightsPage() {
  const now = new Date();
  const insights = await getInsights(DAYS, now);
  const { searches } = insights;

  const areas: Ranked[] = insights.topAreas.map(({ area, count }) => ({
    key: area,
    label: area,
    count,
    ink: NIGHT,
  }));
  const categories: Ranked[] = insights.topCategories.map(({ category, count }) => {
    const { ink } = inkFor(category);
    return { key: category, label: labelFor(category), count, ink, dot: ink };
  });

  return (
    <>
      <Field>
        <SiteHeader search={<SearchBox />} />
        <div className="page pt-8 pb-8 md:pt-10 md:pb-10">
          <h1 className="stretch-display text-xl font-extrabold tracking-[-0.025em] lg:text-2xl">
            How search is doing
          </h1>
          <p className="num mt-2 text-md text-porcelain-2">
            Last {DAYS} days, to {asOf.format(now)} in Lagos
          </p>
          <p className="mt-1 max-w-[62ch] text-porcelain-2">
            Totals from Ariya&rsquo;s search logs. Nobody&rsquo;s words are shown.
          </p>
        </div>
      </Field>

      <main id="main" className="page pt-8 pb-16 md:pt-10">
        <Board insights={insights} />
        {searches > 0 && searches < SMALL_WEEK && (
          <p className="mt-3 text-sm text-mute">
            Only {plural(searches, "search", "searches")} so far, so a single search moves these
            figures a lot.
          </p>
        )}

        <div className="mt-10 md:mt-14">
          {searches ? (
            <div className="grid gap-12 lg:grid-cols-2 lg:gap-14">
              <RankedLine
                title="Areas asked for"
                empty={`No search named an area in the last ${DAYS} days.`}
                rows={areas}
                searches={searches}
              />
              <RankedLine
                title="Categories asked for"
                empty={`No search named a category in the last ${DAYS} days.`}
                rows={categories}
                searches={searches}
              />
            </div>
          ) : (
            <QuietWeek />
          )}
        </div>

        <section aria-labelledby="counting-heading" className="mt-14 border-t border-line pt-8 md:mt-16">
          <h2 id="counting-heading" className="stretch-display text-lg font-extrabold tracking-[-0.02em]">
            How this is counted
          </h2>
          <ul className="mt-4 grid max-w-[68ch] gap-3 text-ink-2">
            {COUNTING.map((line) => (
              <li key={line} className="flex gap-3">
                <span aria-hidden="true" className="mt-[0.55rem] size-1.5 shrink-0 rounded-full bg-night" />
                {line}
              </li>
            ))}
          </ul>
          {searches > 0 && (
            <p className="mt-5 text-ink-2">
              <Link href="/" className={link}>
                Try a search
              </Link>{" "}
              and it will be counted here.
            </p>
          )}
        </section>
      </main>
    </>
  );
}
