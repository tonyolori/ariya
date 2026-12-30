"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import { FilterChips } from "@/app/search/FilterChips";
import { SAMPLE_PROMPTS, searchHref } from "@/app/search/samples";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { EventCard, EventGrid, type EventCardData } from "@/components/EventCard";
import { ChevronIcon } from "@/components/icons";
import { Notice } from "@/components/Notice";
import { UpcomingSection } from "@/components/UpcomingSection";
import { chipsFor, withoutChip, type WireFilters } from "@/lib/search-chips";
import { spreadVariants } from "@/lib/poster-variant";
import { UPCOMING_ON_HOME, upcomingExcept } from "@/lib/upcoming";

type Hit = {
  id: string;
  slug: string;
  title: string;
  venue: string;
  area: string;
  category: string;
  startsAt: string;
  minPriceKobo: number;
  soldOut: boolean;
  ownedBySandbox: boolean;
  reason?: string;
};

/** SearchResult from /api/search, as JSON carries it. */
type Result = { path: "smart" | "fallback"; filters: WireFilters; hits: Hit[]; notice?: string };

type State =
  | { status: "loading"; previous?: Result }
  | { status: "done"; result: Result }
  | { status: "error"; previous?: Result; retry: WireFilters | undefined };

type Sort = "best" | "soonest" | "price";

const SORTS: Record<Sort, string> = { best: "Best match", soonest: "Soonest", price: "Lowest price" };

async function search(query: string, filters?: WireFilters, signal?: AbortSignal): Promise<Result> {
  const response = await fetch("/api/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(filters ? { query, filters } : { query }),
    signal,
  });
  if (!response.ok) throw new Error(`Search answered ${response.status}`);
  return (await response.json()) as Result;
}

const plural = (count: number) => (count === 1 ? "1 event matches" : `${count} events match`);

function sorted(hits: Hit[], sort: Sort): Hit[] {
  if (sort === "soonest") return hits.toSorted((a, b) => a.startsAt.localeCompare(b.startsAt));
  if (sort === "price") return hits.toSorted((a, b) => a.minPriceKobo - b.minPriceKobo);
  return hits;
}

function Skeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 md:gap-6 lg:grid-cols-3" aria-hidden="true">
      {[0, 1, 2].map((key) => (
        <div key={key} className="overflow-hidden rounded-card border border-line">
          <div className="h-[7.5rem] animate-pulse bg-paper" />
          <div className="space-y-3 border-t-[3px] border-line px-4 pt-3.5 pb-4">
            <div className="h-3 w-24 rounded-pill bg-line" />
            <div className="h-4 w-4/5 rounded-pill bg-line" />
            <div className="h-3 w-3/5 rounded-pill bg-line" />
          </div>
        </div>
      ))}
    </div>
  );
}

function SampleList({ label }: { label: string }) {
  return (
    <div>
      <p className="text-sm font-bold text-ink-2">{label}</p>
      <ul className="mt-2.5 flex flex-wrap gap-2">
        {SAMPLE_PROMPTS.map((prompt) => (
          <li key={prompt}>
            <Link
              href={searchHref(prompt)}
              scroll={false}
              className="flex min-h-9 items-center rounded-pill border border-line-2 px-3.5 py-1.5 text-sm font-medium text-ink-2 transition-colors hover:border-ink hover:text-ink"
            >
              {prompt}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ClearAll({ onClick, disabled, className }: { onClick: () => void; disabled: boolean; className: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`shrink-0 text-sm font-semibold underline decoration-ink/35 underline-offset-3 hover:decoration-current disabled:opacity-50 ${className}`}
    >
      Clear all
    </button>
  );
}

/** How this search was read, for anyone curious about the AI. */
function HowItWorks({ path }: { path: Result["path"] }) {
  return (
    <details className="group mt-3 text-sm text-mute">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 font-semibold text-ink-2 hover:text-ink [&::-webkit-details-marker]:hidden">
        How Ariya read this
        <ChevronIcon size={14} className="transition-transform duration-150 group-open:rotate-180" />
      </summary>
      <p className="mt-2 max-w-[68ch]">
        {path === "smart"
          ? "A language model turned your sentence into the stops on the line: area, day, budget and category. Ariya keeps only events that pass every stop, ranks them by meaning and by your words together, and writes each reason from the event's own details."
          : "The language model wasn't available, so simple rules picked out the areas, days and prices in your sentence, and events were matched on your words. Remove any stop that looks wrong."}
      </p>
    </details>
  );
}

/** The home page's results for `query`: chips on a route, the state badge, reasons, every state. */
export function SearchResults({
  query,
  upcoming,
}: {
  query: string;
  /** Upcoming events to show below, less any the results already show. */
  upcoming: (EventCardData & { id: string })[];
}) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [sort, setSort] = useState<Sort>("best");
  const pending = useRef<AbortController | null>(null);

  function run(filters?: WireFilters, previous?: Result) {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setState({ status: "loading", previous });
    search(query, filters, controller.signal).then(
      (result) => setState({ status: "done", result }),
      (error: unknown) => {
        if (controller.signal.aborted) return;
        console.error(error);
        setState({ status: "error", previous, retry: filters });
      },
    );
  }

  useEffect(() => {
    const controller = new AbortController();
    pending.current = controller;
    search(query, undefined, controller.signal).then(
      (result) => setState({ status: "done", result }),
      (error: unknown) => {
        if (controller.signal.aborted) return;
        console.error(error);
        setState({ status: "error", retry: undefined });
      },
    );
    return () => controller.abort();
  }, [query]);

  const result = state.status === "done" ? state.result : state.previous;
  const busy = state.status === "loading";
  const hits = useMemo(() => (result ? sorted(result.hits, sort) : []), [result, sort]);
  const fallback = result?.path === "fallback";
  const chips = result ? chipsFor(result.filters) : [];

  const removeChip = (chipId: string) => result && run(withoutChip(result.filters, chipId), result);
  const clearAll = () =>
    result &&
    run({ areas: [], categories: [], freeOnly: false, freeText: result.filters.freeText }, result);

  let heading = "Searching…";
  if (state.status === "error") heading = "Search didn't go through";
  else if (result && !busy) heading = hits.length ? `${plural(hits.length)} your search` : "No events match all of that";

  const looks = spreadVariants(hits.map((hit) => ({ ...hit, copy: hit.ownedBySandbox })));
  const others = upcomingExcept(upcoming, result?.hits.map((hit) => hit.id) ?? [], UPCOMING_ON_HOME);

  return (
    <>
      <section aria-labelledby="results-heading" aria-busy={busy} className="mt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <h1 id="results-heading" className="stretch-display text-lg font-extrabold tracking-[-0.02em]" aria-live="polite">
            {heading}
          </h1>
          {result && hits.length > 1 && (
            <label className="flex items-center gap-1.5 text-sm text-mute">
              Sort by
              <span className="relative">
                <select
                  value={sort}
                  onChange={(event) => setSort(event.target.value as Sort)}
                  className="appearance-none bg-transparent pr-5 font-bold text-ink focus-visible:outline-2"
                >
                  {Object.entries(SORTS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                <ChevronIcon size={13} className="pointer-events-none absolute top-1/2 right-0 -translate-y-1/2 text-ink" />
              </span>
            </label>
          )}
        </div>

        {result && (
          <div className="mt-2.5 flex flex-col gap-2.5 md:flex-row md:items-center md:gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-ink-2">Ariya understood</span>
              {fallback ? (
                <Badge tone="line" dot="#8e98b6">
                  Keyword search
                </Badge>
              ) : (
                <Badge dot="#f4b400">Smart search</Badge>
              )}
              {chips.length > 0 && (
                <ClearAll onClick={clearAll} disabled={busy} className="ml-auto md:hidden" />
              )}
            </div>
            {chips.length > 0 ? (
              <div className="flex min-w-0 items-center gap-2.5 md:ml-2.5">
                {/* On a phone the route runs edge to edge and scrolls sideways. */}
                <div className="scroll-row -mx-5 -my-1.5 min-w-0 px-5 py-1.5 md:mx-0 md:px-1 md:-ml-1">
                  <FilterChips filters={result.filters} fallback={fallback} onRemove={removeChip} busy={busy} />
                </div>
                <ClearAll onClick={clearAll} disabled={busy} className="max-md:hidden" />
              </div>
            ) : (
              <span className="text-sm text-mute md:ml-2.5">No area, day or price, so every upcoming event was in play.</span>
            )}
          </div>
        )}

        {result && <HowItWorks path={result.path} />}

        {fallback && result.notice && !busy && (
          <Notice tone="warning" title={result.notice} className="mt-4" role="status">
            This can happen when many people search at once or the model is down. Results are matched on your words.
          </Notice>
        )}

        <div className="mt-5">
          {state.status === "error" && (
            <Notice tone="error" title="We couldn't reach Ariya's search." role="alert">
              Check your connection, then try again.
              <div className="mt-2.5">
                <Button variant="outline" size="sm" onClick={() => run(state.retry, state.previous)}>
                  Try again
                </Button>
              </div>
            </Notice>
          )}
          {busy && !result && <Skeleton />}
          {result && hits.length > 0 && state.status !== "error" && (
            <div className={busy ? "opacity-55 transition-opacity" : "transition-opacity"}>
              <EventGrid label="Search results">
                {hits.map((hit, index) => (
                  <EventCard key={hit.id} event={hit} reason={hit.reason} look={looks[index]} />
                ))}
              </EventGrid>
            </div>
          )}
          {result && !busy && !hits.length && state.status === "done" && (
            <div className="rounded-card border border-dashed border-line-2 px-5 py-6">
              <p className="text-base font-semibold">
                {chips.length
                  ? "Every stop has to match. Remove one on the line above to widen the search."
                  : "Nothing upcoming matched those words."}
              </p>
              <div className="mt-4">
                <SampleList label="Or try one of these" />
              </div>
            </div>
          )}
        </div>
      </section>
      <UpcomingSection events={others} />
    </>
  );
}

export { SampleList };
