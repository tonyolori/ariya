import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { SoldBar } from "@/app/organizer/SoldBar";
import { SearchBox } from "@/app/search/SearchBox";
import { buttonClass } from "@/components/Button";
import { Field } from "@/components/Field";
import { SiteHeader } from "@/components/SiteHeader";
import { inkFor, labelFor } from "@/lib/category-ink";
import { LIMITS } from "@/lib/constants";
import { periodLine } from "@/lib/period-line";
import { figuresShown, getInsights, MIN_SAMPLE, type Insights } from "@/server/insights";

export const metadata: Metadata = {
  title: "How search is doing",
  description: "How Ariya's plain-language search has done over the last 7 days, in aggregates only.",
};

// Fresh figures on every visit; the aggregate is one cheap query.
export const dynamic = "force-dynamic";

const DAYS = 7;
/** Below these, one search or one person moves the figures a lot, and the page says so. */
const SMALL_WEEK = 20;
const FEW_VISITORS = 5;
/** The night token itself, so the area bars follow the palette. */
const NIGHT = "var(--color-night)";

const count = new Intl.NumberFormat("en-NG");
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
type Figure = { label: string; value: string | null; unit?: string; note: ReactNode; tooFew?: boolean };

function figures(insights: Insights): Figure[] {
  const { searches, visitors, typed, neededModel, fallbacks, fallbackRate, fallbackReasons, modelP50Ms, modelP95Ms } =
    insights;
  const edits = searches - typed;
  const shown = figuresShown(insights);
  const answers = insights.kinds.model;
  return [
    {
      label: "Searches",
      value: count.format(searches),
      note: searches
        ? `From ${plural(visitors, "visitor", "visitors")}. ${count.format(typed)} typed, ${count.format(edits)} ${edits === 1 ? "filter change" : "filter changes"}.`
        : "Typed searches and filter changes, from every visitor.",
    },
    {
      label: "Fell back to keywords",
      value: shown.fallback ? percent(fallbackRate) : null,
      tooFew: neededModel > 0 && !shown.fallback,
      note: !neededModel ? (
        "No search has needed the model yet, so none has fallen back."
      ) : (
        <>
          {shown.fallback
            ? `${count.format(fallbacks)} of the ${plural(neededModel, "search", "searches")} that needed the model.`
            : `Too few searches needing the model yet (${count.format(neededModel)}): a share needs ${MIN_SAMPLE}.`}
          <span className="num mt-1 block text-ink-2">
            Limits {count.format(fallbackReasons.limits)} · Timeouts {count.format(fallbackReasons.timeouts)} · Unavailable{" "}
            {count.format(fallbackReasons.unavailable)}
          </span>
        </>
      ),
    },
    {
      label: "Model answer (p50)",
      value: shown.p50 && modelP50Ms !== null ? count.format(modelP50Ms) : null,
      unit: "ms",
      note: shown.p50
        ? `The middle time, from ${plural(answers, "model answer", "model answers")}: half were quicker.`
        : "No search has been answered by the model yet.",
    },
    {
      label: "Slow model answer (p95)",
      value: shown.p95 && modelP95Ms !== null ? count.format(modelP95Ms) : null,
      tooFew: answers > 0 && !shown.p95,
      unit: "ms",
      note: shown.p95
        ? `19 in 20 of ${plural(answers, "model answer", "model answers")} were ready within this time.`
        : answers
          ? `Too few model answers yet (${count.format(answers)}): the slow end needs ${MIN_SAMPLE}.`
          : "No search has been answered by the model yet.",
    },
  ];
}

/** The departures board: four figures on one ruled row, two by two on a phone. */
function Board({ insights }: { insights: Insights }) {
  return (
    // The board is the size container (a cell can't be one and share the board's rows), so
    // each figure scales with its share of the board's width: a half on a phone, a quarter on lg.
    <section aria-labelledby="board-heading" className="@container">
      <h2 id="board-heading" className="sr-only">
        The week in figures
      </h2>
      <dl className="grid grid-cols-2 gap-px border-y border-line bg-line lg:grid-cols-4">
        {figures(insights).map(({ label, value, unit, note, tooFew }) => (
          // Each cell shares the board's rows, so labels, figures and notes line up across a row.
          <div
            key={label}
            className="row-span-3 grid grid-rows-subgrid gap-y-2 bg-white py-5 pr-3 pl-4 max-lg:odd:pl-0 sm:pr-5 sm:pl-5 lg:py-7 lg:first:pl-0"
          >
            <dt className="text-sm font-semibold text-pretty text-ink-2">{label}</dt>
            {/* Door-count steps: the figures outrank the page title, and shrink to fit their cell. */}
            <dd className="num stretch-title flex flex-wrap items-baseline gap-x-1 text-[clamp(1.75rem,10cqi,4rem)] lg:text-[clamp(1.75rem,5cqi,4rem)] leading-none font-extrabold tracking-[-0.025em] lg:gap-x-1.5">
              {value === null ? (
                <>
                  <span aria-hidden="true" className="font-normal text-mute">
                    —
                  </span>
                  <span className="sr-only">{tooFew ? "Not enough yet" : "None yet"}</span>
                </>
              ) : (
                <>
                  <span>{value}</span>
                  {unit && <span className="text-md font-bold tracking-normal text-ink-2 lg:text-lg">{unit}</span>}
                </>
              )}
            </dd>
            <dd className="max-w-[30ch] text-sm text-pretty text-mute">{note}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The quicker answers, so the model's figures above aren't read as the whole story. */
function OtherAnswers({ insights: { kinds, otherP50Ms } }: { insights: Insights }) {
  const parts = [
    kinds.cache && plural(kinds.cache, "repeat from the 10-minute cache", "repeats from the 10-minute cache"),
    kinds.filters && plural(kinds.filters, "filter change", "filter changes"),
    kinds.keyword && plural(kinds.keyword, "keyword answer", "keyword answers"),
  ].filter(Boolean);
  if (!parts.length && !kinds.unknown) return null;
  return (
    <p className="mt-3 max-w-[72ch] text-sm text-pretty text-mute">
      {parts.length > 0 && (
        <>
          Not in the model&rsquo;s times: {parts.join(", ")}.{" "}
          {otherP50Ms !== null && (
            <>
              Repeats and filter changes were typically ready in{" "}
              <span className="num">{count.format(otherP50Ms)} ms</span>.{" "}
            </>
          )}
        </>
      )}
      {kinds.unknown > 0 &&
        `${plural(kinds.unknown, "search was", "searches were")} logged before Ariya noted what answered, so ${kinds.unknown === 1 ? "it isn't" : "they aren't"} timed or in the fallback share.`}
    </p>
  );
}

type Ranked = { key: string; label: string; count: number; rank: number; tied: boolean; ink: string; href: string; dot?: string };

/** A ranked list drawn as a line: a station per place, a bar for each one's share of typed searches. */
function RankedLine({
  title,
  empty,
  rows,
  typed,
  named,
  none,
  noneLabel,
}: {
  title: string;
  empty: string;
  rows: Ranked[];
  typed: number;
  named: number;
  none: number;
  noneLabel: string;
}) {
  const id = `${title.toLowerCase().replaceAll(" ", "-")}-heading`;
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="stretch-display text-lg font-extrabold tracking-[-0.02em]">
        {title}
      </h2>
      <p className="mt-1 text-sm text-pretty text-mute">
        {named > rows.length ? `Top ${rows.length} of ${count.format(named)}, as a` : "As a"} share of the{" "}
        {plural(typed, "typed search", "typed searches")}. A search can name more than one.
      </p>
      {rows.length ? (
        <ol className="mt-4 border-t border-line">
          {rows.map((row) => (
            <li
              key={row.key}
              className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2.5 border-b border-line py-3.5"
            >
              <span className="num grid size-7 place-items-center rounded-full border-[1.5px] border-night text-xs font-bold">
                <span className="sr-only">{row.tied ? "Joint number " : "Number "}</span>
                <span aria-hidden={row.tied || undefined}>{row.tied ? `=${row.rank}` : row.rank}</span>
                {row.tied && <span className="sr-only">{row.rank}</span>}
              </span>
              <Link href={row.href} className="flex min-w-0 items-center gap-2 font-semibold underline decoration-ink/25 underline-offset-3 hover:decoration-current">
                {row.dot && (
                  <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: row.dot }} />
                )}
                <span className="truncate">{row.label}</span>
              </Link>
              <span className="num text-right text-sm text-mute">
                <span className="text-base font-bold text-ink">{count.format(row.count)}</span>{" "}
                {row.count === 1 ? "search" : "searches"} · {percent(row.count / typed)}
              </span>
              <SoldBar part={row.count} whole={typed} ink={row.ink} className="col-span-2 col-start-2" />
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-4 border-t border-line pt-4 text-ink-2">{empty}</p>
      )}
      {typed > 0 && (
        <p className="num mt-3 text-sm text-mute">
          {noneLabel}: {count.format(none)} · {percent(none / typed)}
        </p>
      )}
    </section>
  );
}

/** Ranks with ties marked: a rank shared by more than one row reads "=3". */
function withTies<T extends { rank: number }>(rows: T[]): (T & { tied: boolean })[] {
  return rows.map((row) => ({ ...row, tied: rows.filter((other) => other.rank === row.rank).length > 1 }));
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
  `Each search is logged with the filters Ariya understood, what answered it and how long it took. This page adds those up over the ${DAYS} days up to now. Visitors are counted by a scrambled form of their address, never the address itself.`,
  `Smart search asks an AI model what you meant, then finds events by meaning. Keyword search matches your words instead. It answers when the model is unavailable, slower than ${LIMITS.llmTimeoutMs / 1000} seconds, or over its hourly or daily limit, and the results say so.`,
  `The model's times leave out what never reached it: the same search again within ${LIMITS.searchCacheMinutes} minutes, served from a cache, and filter changes on the results. The fallback share counts only searches that needed the model.`,
  "Answer times are measured on the server, from the search arriving to its results being ready, so the network to your phone is not included.",
  "The area and category lists count typed searches only, so removing a filter doesn't count a place again. A search counts once for each name it gave.",
  `The words people type are kept for ${LIMITS.searchTextRetentionDays} days to evaluate search, then deleted. They are never shown here or anywhere else on Ariya.`,
];

/** Public aggregates of the last week's searches. No query text ever reaches this page. */
export default async function InsightsPage() {
  const now = new Date();
  const since = new Date(now.getTime() - DAYS * 24 * 60 * 60 * 1000);
  const insights = await getInsights(DAYS, now);
  const { searches, visitors, typed } = insights;

  const areas: Ranked[] = withTies(insights.topAreas).map(({ name, count, rank, tied }) => ({
    key: name,
    label: name,
    count,
    rank,
    tied,
    ink: NIGHT,
    href: `/browse?area=${encodeURIComponent(name)}`,
  }));
  const categories: Ranked[] = withTies(insights.topCategories).map(({ name, count, rank, tied }) => {
    const { css } = inkFor(name);
    return { key: name, label: labelFor(name), count, rank, tied, ink: css.ink, dot: css.ink, href: `/browse?category=${name}` };
  });

  return (
    <>
      <Field>
        <SiteHeader search={<SearchBox />} />
        <div className="page pt-8 pb-8 md:pt-10 md:pb-10">
          <h1 className="stretch-display text-xl font-extrabold tracking-[-0.025em] lg:text-2xl">
            How search is doing
          </h1>
          <p className="num mt-2 text-md text-pretty text-porcelain-2">{periodLine(since, now)}</p>
          <p className="mt-1 max-w-[62ch] text-pretty text-porcelain-2">
            Totals from Ariya&rsquo;s search logs. Smart search reads what you type with an AI model; when it
            can&rsquo;t, keyword search matches your words instead. Nobody&rsquo;s words are shown.
          </p>
        </div>
      </Field>

      <main id="main" className="page pt-8 pb-16 md:pt-10">
        <Board insights={insights} />
        <OtherAnswers insights={insights} />
        {searches > 0 && (searches < SMALL_WEEK || visitors < FEW_VISITORS) && (
          <p className="mt-3 max-w-[72ch] text-sm text-pretty text-mute">
            Only {plural(searches, "search", "searches")} from {plural(visitors, "visitor", "visitors")} so far, so one
            person moves these figures a lot. Ariya&rsquo;s own testing is counted too.
          </p>
        )}

        <div className="mt-10 md:mt-14">
          {searches ? (
            <div className="grid gap-12 lg:grid-cols-2 lg:gap-14">
              <RankedLine
                title="Areas asked for"
                empty={`No typed search named an area in the last ${DAYS} days.`}
                rows={areas}
                typed={typed}
                named={insights.areasNamed}
                none={insights.noArea}
                noneLabel="Named no area"
              />
              <RankedLine
                title="Categories asked for"
                empty={`No typed search named a category in the last ${DAYS} days.`}
                rows={categories}
                typed={typed}
                named={insights.categoriesNamed}
                none={insights.noCategory}
                noneLabel="Named no category"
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
          <ul className="mt-4 grid max-w-[68ch] gap-3 text-pretty text-ink-2">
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
