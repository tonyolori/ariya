"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { FilterChips } from "@/app/search/FilterChips";
import { focusResultsNext, takeFocusResults } from "@/app/search/focus-next";
import { SAMPLE_PROMPTS } from "@/app/search/samples";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { EventCard, EventGrid, type EventCardData } from "@/components/EventCard";
import { ChevronIcon } from "@/components/icons";
import { Notice } from "@/components/Notice";
import { UpcomingSection } from "@/components/UpcomingSection";
import { cssColor } from "@/lib/palette";
import { chipsFor, choicesFor, withChoice, withoutChip, type WireFilters } from "@/lib/search-chips";
import { readSearchState, searchHref, SORTS, type SearchSort } from "@/lib/search-url";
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

/** Why a search didn't come back: no connection, too many searches, or a fault at Ariya. */
type Failure = "network" | "busy" | "server";

/**
 * `edited` is the line the visitor changed (in the address as stops); without it the results
 * are Ariya's own reading of the sentence.
 */
type State =
  | { status: "loading"; previous?: Result; edited?: WireFilters }
  | { status: "done"; result: Result; edited: boolean }
  | { status: "error"; previous?: Result; edited?: WireFilters; failure: Failure };

/** The last change to the line, to put back with Undo. */
type Undo = { message: string; result: Result; edited: boolean };

class SearchFailed extends Error {
  constructor(readonly failure: Failure) {
    super(`search failed: ${failure}`);
  }
}

async function search(query: string, filters?: WireFilters, signal?: AbortSignal): Promise<Result> {
  let response: Response;
  try {
    response = await fetch("/api/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(filters ? { query, filters } : { query }),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new SearchFailed("network");
  }
  if (response.status === 429) throw new SearchFailed("busy");
  if (!response.ok) throw new SearchFailed("server");
  return (await response.json()) as Result;
}

const FAILURES: Record<Failure, { title: string; body: string }> = {
  network: { title: "We couldn't reach Ariya's search.", body: "Check your connection, then try again." },
  busy: {
    title: "There have been lots of searches from here.",
    body: "Give it a minute, then try again.",
  },
  server: { title: "Something went wrong on Ariya's side.", body: "It isn't your connection. Try again in a moment." },
};

const plural = (count: number) => (count === 1 ? "1 event matches" : `${count} events match`);

function sorted(hits: Hit[], sort: SearchSort): Hit[] {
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

/** Ways to ask, as links that search them. On the field the pills turn porcelain. */
export function SampleList({
  label,
  onNight = false,
  limit = SAMPLE_PROMPTS.length,
}: {
  label: string;
  onNight?: boolean;
  /** How many to show on a phone; every one shows from md up. */
  limit?: number;
}) {
  const pill = onNight
    ? "border-porcelain/35 text-porcelain-2 hover:border-porcelain hover:text-porcelain"
    : "border-line-2 text-ink-2 hover:border-ink hover:text-ink";
  return (
    <div>
      <p className={`text-sm font-bold ${onNight ? "text-porcelain-2" : "text-ink-2"}`}>{label}</p>
      <ul className="mt-2.5 flex flex-wrap gap-2">
        {SAMPLE_PROMPTS.map((prompt, index) => (
          <li key={prompt} className={index >= limit ? "max-md:hidden" : undefined}>
            <Link
              href={searchHref(prompt)}
              scroll={false}
              onClick={focusResultsNext}
              className={`flex min-h-9 items-center rounded-pill border px-3.5 py-1.5 text-sm font-medium text-pretty transition-colors ${pill}`}
            >
              {prompt}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ClearAll({ onClick, busy, className }: { onClick: () => void; busy: boolean; className: string }) {
  return (
    <button
      data-clear-all
      type="button"
      onClick={onClick}
      aria-disabled={busy || undefined}
      className={`shrink-0 text-sm font-semibold underline decoration-ink/35 underline-offset-3 hover:decoration-current aria-disabled:opacity-50 ${className}`}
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
      <p className="mt-2 max-w-[68ch] text-pretty">
        {path === "smart"
          ? "A language model turned your sentence into the stops on the line: area, day, budget and category. Ariya keeps only events that pass every stop, ranks them by meaning and by your words together, and writes each reason from the event's own details."
          : "The language model wasn't available, so simple rules picked out the areas, days and prices in your sentence, and events were matched on your words. Remove any stop that looks wrong."}{" "}
        <Link href="/insights" className="font-semibold text-ink-2 underline decoration-ink/35 underline-offset-3 hover:decoration-current">
          See how searches have gone this week
        </Link>
      </p>
    </details>
  );
}

/** A stop's choices, under the line: pick one to change the stop, or Escape to leave it. */
function StopChoices({
  id,
  filters,
  chipId,
  label,
  onPick,
  onClose,
}: {
  id: string;
  filters: WireFilters;
  chipId: string;
  label: string;
  onPick: (choiceId: string) => void;
  onClose: () => void;
}) {
  const choices = choicesFor(filters, chipId);
  return (
    <div
      id={id}
      role="group"
      aria-label={`Change ${label} to`}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
      className="mt-2.5 rounded-control border border-line-2 bg-paper px-3.5 py-3"
    >
      <p className="text-sm font-bold text-ink-2">Change {label} to</p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {choices.map((choice) => (
          <li key={choice.id}>
            <button
              type="button"
              onClick={() => onPick(choice.id)}
              className="flex min-h-9 items-center rounded-pill border border-line-2 bg-white px-3.5 text-sm font-semibold text-ink-2 transition-colors hover:border-ink hover:text-ink"
            >
              {choice.label}
            </button>
          </li>
        ))}
        <li>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-9 items-center px-2 text-sm font-semibold text-mute underline decoration-ink/35 underline-offset-3 hover:text-ink"
          >
            Keep {label}
          </button>
        </li>
      </ul>
    </div>
  );
}

/**
 * The home page's results for `query`: chips on a route, the state badge, reasons, every state.
 * A changed line and the sort live in the address, so Back, refresh and a shared link keep
 * them; starting from changed stops never asks the model to read the sentence again.
 */
export function SearchResults({
  query,
  upcoming,
}: {
  query: string;
  /** Upcoming events to show below, less any the results already show. */
  upcoming: (EventCardData & { id: string })[];
}) {
  const params = useSearchParams();
  const paramString = params.toString();
  const [state, setState] = useState<State>({ status: "loading" });
  const [sort, setSort] = useState<SearchSort>(() => readSearchState(new URLSearchParams(paramString)).sort);
  const [changing, setChanging] = useState<string | undefined>();
  const [undo, setUndo] = useState<Undo | undefined>();
  const pending = useRef<AbortController | null>(null);
  /** The address this component last wrote, so its own writes aren't read back as a new search. */
  const written = useRef<string | null>(null);
  /** Where focus goes once the line has redrawn after a stop was removed. */
  const focusAfter = useRef<number | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const routeRef = useRef<HTMLDivElement>(null);
  const choicesId = useId();

  function writeAddress(edited: WireFilters | undefined, nextSort: SearchSort) {
    const href = searchHref(query, { filters: edited, sort: nextSort });
    written.current = href.slice(2);
    window.history.replaceState(null, "", href);
  }

  function run(edited: WireFilters | undefined, previous?: Result) {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setState({ status: "loading", previous, edited });
    search(query, edited, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setState({ status: "done", result, edited: Boolean(edited) });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        console.error(error);
        const failure = error instanceof SearchFailed ? error.failure : "server";
        setState({ status: "error", previous, edited, failure });
      },
    );
  }

  // The address decides the search: on arrival, on Back, and when the same sentence is sent
  // again from the header (the bare `?q=` then asks for a fresh read).
  useEffect(() => {
    if (paramString === written.current) return;
    const fromAddress = readSearchState(new URLSearchParams(paramString));
    setSort(fromAddress.sort);
    setChanging(undefined);
    setUndo(undefined);
    run(fromAddress.filters);
    // `run` reads only refs and `query`, which keys this component.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramString]);

  useEffect(() => () => pending.current?.abort(), []);

  // A sample tap or a submitted search lands on the heading, with the line in view below it.
  useEffect(() => {
    if (!takeFocusResults()) return;
    headingRef.current?.scrollIntoView({ block: "start" });
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  const busy = state.status === "loading";
  const result = state.status === "done" ? state.result : state.previous;
  // While a changed line is searched, it is the line shown.
  const lineFilters = (state.status !== "done" && state.edited) || result?.filters;
  const chips = lineFilters ? chipsFor(lineFilters) : [];
  const chipKey = chips.map((chip) => chip.id).join("|");
  const hits = useMemo(() => (result ? sorted(result.hits, sort) : []), [result, sort]);
  const fallback = result?.path === "fallback";

  // After a stop goes, focus moves to the stop that took its place, else the one before it,
  // else Clear all, else the heading: never back to the top of the page.
  useEffect(() => {
    const index = focusAfter.current;
    if (index === null) return;
    focusAfter.current = null;
    const removes = routeRef.current?.querySelectorAll<HTMLButtonElement>("[data-stop-remove]") ?? [];
    // Clear all is drawn twice, one for each width; take the one on screen.
    const clear = [...document.querySelectorAll<HTMLButtonElement>("[data-clear-all]")].find(
      (button) => button.offsetParent !== null,
    );
    const target = removes[index] ?? removes[index - 1] ?? clear ?? headingRef.current;
    target?.focus();
  }, [chipKey]);

  function edit(next: WireFilters, message: string) {
    if (busy || !result || !lineFilters) return;
    setUndo({ message, result, edited: state.status === "done" && state.edited });
    setChanging(undefined);
    writeAddress(next, sort);
    run(next, result);
  }

  function removeChip(chipId: string) {
    if (busy || !lineFilters) return;
    const index = chips.findIndex((chip) => chip.id === chipId);
    const label = chips[index]?.label ?? "that stop";
    focusAfter.current = index;
    edit(withoutChip(lineFilters, chipId), `Removed ${label}.`);
  }

  function clearAll() {
    if (busy || !lineFilters) return;
    focusAfter.current = 0;
    edit({ areas: [], categories: [], freeOnly: false, freeText: lineFilters.freeText }, "Cleared every stop.");
  }

  function openChoices(chipId: string) {
    if (busy) return;
    setChanging((open) => (open === chipId ? undefined : chipId));
  }

  function closeChoices() {
    const chipId = changing;
    setChanging(undefined);
    if (chipId) routeRef.current?.querySelector<HTMLButtonElement>(`[data-stop-change="${CSS.escape(chipId)}"]`)?.focus();
  }

  function pickChoice(choiceId: string) {
    if (!changing || !lineFilters) return;
    const before = chips.find((chip) => chip.id === changing)?.label ?? "that stop";
    const next = withChoice(lineFilters, changing, choiceId, new Date());
    const after = chipsFor(next).find((chip) => !chips.some((old) => old.id === chip.id && old.label === chip.label));
    const chipId = changing;
    edit(next, after ? `Changed ${before} to ${after.label}.` : `Changed ${before}.`);
    // The changed stop keeps its place; send focus back to it once it redraws.
    requestAnimationFrame(() => {
      const id = chipId.startsWith("area:") || chipId.startsWith("category:") ? `${chipId.split(":")[0]}:${choiceId}` : chipId;
      routeRef.current?.querySelector<HTMLButtonElement>(`[data-stop-change="${CSS.escape(id)}"]`)?.focus();
    });
  }

  function putBack() {
    if (!undo) return;
    pending.current?.abort();
    setState({ status: "done", result: undo.result, edited: undo.edited });
    writeAddress(undo.edited ? undo.result.filters : undefined, sort);
    setUndo(undefined);
    headingRef.current?.focus();
  }

  function changeSort(next: SearchSort) {
    setSort(next);
    writeAddress(state.status === "done" ? (state.edited ? state.result.filters : undefined) : state.edited, next);
  }

  let heading = "Searching…";
  if (state.status === "error") heading = "Search didn't go through";
  else if (result && !busy) heading = hits.length ? `${plural(hits.length)} your search` : "No events match all of that";

  const others = upcomingExcept(upcoming, result?.hits.map((hit) => hit.id) ?? [], UPCOMING_ON_HOME);
  const changingLabel = chips.find((chip) => chip.id === changing)?.label;

  return (
    <>
      <section aria-labelledby="results-heading" aria-busy={busy} className="mt-6">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-y-2.5 md:grid-cols-[minmax(0,1fr)_auto] md:items-baseline md:gap-x-6">
          <h1
            id="results-heading"
            ref={headingRef}
            tabIndex={-1}
            className="stretch-display scroll-mt-4 text-lg font-extrabold tracking-[-0.02em] text-balance focus:outline-none md:col-start-1 md:row-start-1"
            aria-live="polite"
          >
            {heading}
          </h1>
          {result && hits.length > 1 && (
            <label className="flex items-center gap-1.5 text-sm text-mute max-md:order-last md:col-start-2 md:row-start-1">
              Sort by
              <span className="relative">
                <select
                  value={sort}
                  onChange={(event) => changeSort(event.target.value as SearchSort)}
                  className="field-sizing-content appearance-none bg-transparent pr-5 font-bold text-ink focus-visible:outline-2"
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

          {lineFilters && (
            <div className="flex flex-col gap-2.5 md:col-span-2 md:flex-row md:items-center md:gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-ink-2">Ariya understood</span>
                {fallback ? (
                  <Badge tone="line" dot={cssColor("porcelain-3")}>
                    Keyword search
                  </Badge>
                ) : (
                  <Badge dot={cssColor("amber")}>Smart search</Badge>
                )}
                {chips.length > 0 && <ClearAll onClick={clearAll} busy={busy} className="ml-auto md:hidden" />}
              </div>
              {chips.length > 0 ? (
                <div className="flex min-w-0 items-center gap-2.5 md:ml-2.5">
                  {/* On a phone the route runs edge to edge, scrolls sideways and fades at the edge. */}
                  <div
                    ref={routeRef}
                    className="scroll-row -mx-5 -my-2 min-w-0 px-5 py-2 max-md:edge-fade md:mx-0 md:-ml-1 md:px-1"
                  >
                    <FilterChips
                      filters={lineFilters}
                      fallback={fallback}
                      onRemove={removeChip}
                      onChange={openChoices}
                      changing={changing}
                      choicesId={choicesId}
                      busy={busy}
                    />
                  </div>
                  <ClearAll onClick={clearAll} busy={busy} className="max-md:hidden" />
                </div>
              ) : (
                <span className="text-sm text-mute md:ml-2.5">
                  No area, day or price, so every upcoming event was in play.
                </span>
              )}
            </div>
          )}
        </div>

        {changing && changingLabel && lineFilters && (
          <StopChoices
            id={choicesId}
            filters={lineFilters}
            chipId={changing}
            label={changingLabel}
            onPick={pickChoice}
            onClose={closeChoices}
          />
        )}

        {/* The last change, said aloud and undoable: Undo puts the earlier results back as they were. */}
        <div role="status" className="empty:hidden mt-2.5">
          {undo && (
            <p className="flex flex-wrap items-center gap-x-2 text-sm text-ink-2">
              <span>
                {undo.message}
                {busy && <span className="sr-only"> Searching again.</span>}
              </span>
              <span aria-hidden="true" className="text-mute">
                ·
              </span>
              <button
                type="button"
                onClick={putBack}
                className="font-semibold text-ink underline decoration-ink/35 underline-offset-3 hover:decoration-current"
              >
                Undo
              </button>
            </p>
          )}
        </div>

        {result && <HowItWorks path={result.path} />}

        {fallback && result.notice && !busy && (
          <Notice tone="warning" title={result.notice} className="mt-4" role="status">
            This can happen when many people search at once or the model is down. Results are matched on your words.
          </Notice>
        )}

        <div className="mt-5">
          {state.status === "error" && (
            <Notice tone="error" title={FAILURES[state.failure].title} role="alert">
              {FAILURES[state.failure].body}
              <div className="mt-2.5">
                <Button variant="outline" size="sm" onClick={() => run(state.edited, state.previous)}>
                  Try again
                </Button>
              </div>
            </Notice>
          )}
          {busy && !result && <Skeleton />}
          {result && hits.length > 0 && state.status !== "error" && (
            <div className={busy ? "opacity-55 transition-opacity" : "transition-opacity"}>
              <EventGrid label="Search results">
                {hits.map((hit) => (
                  <EventCard key={hit.id} event={hit} reason={hit.reason} headingLevel="h2" />
                ))}
              </EventGrid>
            </div>
          )}
          {result && !busy && !hits.length && state.status === "done" && (
            <div className="rounded-card border border-dashed border-line-2 px-5 py-6">
              <p className="text-base font-semibold text-pretty">
                {chips.length
                  ? "Every stop has to match. Change or remove one on the line above to widen the search."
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
