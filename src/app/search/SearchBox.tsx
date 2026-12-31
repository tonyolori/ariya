"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";

import { focusResultsNext } from "@/app/search/focus-next";
import { searchHref } from "@/app/search/samples";
import { ArrowIcon, SearchIcon } from "@/components/icons";

/** The same limit the search route enforces. */
const MAX_LENGTH = 200;

/** The header search: say the night you want, and the home page searches for it. */
export function SearchBox({ initialQuery = "" }: { initialQuery?: string }) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const inputId = useId();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = query.trim();
    if (text) focusResultsNext();
    // The bare sentence: Ariya reads it afresh, even when it's the one already on screen.
    router.push(text ? searchHref(text) : "/", { scroll: false });
  }

  return (
    <form role="search" action="/" onSubmit={submit} className="w-full">
      <label htmlFor={inputId} className="sr-only">
        Describe the night you want
      </label>
      <div className="flex h-[2.875rem] items-center gap-3 rounded-pill border border-night-3 bg-night-2 pr-1 pl-[1.125rem] transition-colors focus-within:border-porcelain-3">
        <SearchIcon className="shrink-0 text-porcelain-2" />
        <input
          id={inputId}
          name="q"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          maxLength={MAX_LENGTH}
          placeholder="Something chill in Lekki this Friday…"
          autoComplete="off"
          enterKeyHint="search"
          className="min-w-0 flex-1 truncate bg-transparent text-base font-medium text-porcelain placeholder:text-porcelain-3 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        <button
          type="submit"
          className="grid size-[2.375rem] shrink-0 place-items-center rounded-full bg-amber text-night transition-colors hover:bg-amber-press"
        >
          <ArrowIcon size={16} />
          <span className="sr-only">Search</span>
        </button>
      </div>
    </form>
  );
}
