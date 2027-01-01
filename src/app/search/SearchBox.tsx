"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState, type FormEvent } from "react";

import { focusResultsNext } from "@/app/search/focus-next";
import { searchHref } from "@/app/search/samples";
import { ArrowIcon, SearchIcon } from "@/components/icons";

/** The same limit the search route enforces. */
const MAX_LENGTH = 200;

/** Short asks the empty box cycles through, so a first-time visitor sees what it takes. */
const PLACEHOLDERS = [
  "Something chill in Lekki this Friday…",
  "Amapiano on the Island tonight…",
  "Comedy in Ikeja this weekend…",
  "Free tech meetup in Yaba…",
  "Sunday brunch in Ikoyi…",
];

/** The header search: say the night you want, and the home page searches for it. */
export function SearchBox({ initialQuery = "" }: { initialQuery?: string }) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const inputId = useId();
  const [hint, setHint] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => setHint((index) => (index + 1) % PLACEHOLDERS.length), 3500);
    return () => clearInterval(timer);
  }, []);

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
      <div className="flex h-[2.875rem] items-center gap-3 rounded-pill border border-night-3 bg-night-2/80 pr-1 pl-[1.125rem] shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] backdrop-blur-sm transition-[border-color,box-shadow] duration-200 focus-within:border-amber/60 focus-within:shadow-[inset_0_1px_0_rgb(255_255_255/0.06),0_0_0_4px_rgb(244_180_0/0.14)] hover:border-porcelain-3/60">
        <SearchIcon className="shrink-0 text-porcelain-2" />
        <input
          id={inputId}
          name="q"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          maxLength={MAX_LENGTH}
          placeholder={PLACEHOLDERS[hint]}
          autoComplete="off"
          enterKeyHint="search"
          className="min-w-0 flex-1 truncate bg-transparent text-base font-medium text-porcelain placeholder:text-porcelain-3 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        <button
          type="submit"
          className="grid size-[2.375rem] shrink-0 place-items-center rounded-full bg-amber text-night transition-[background-color,scale] duration-200 hover:bg-amber-press active:scale-95"
        >
          <ArrowIcon size={16} />
          <span className="sr-only">Search</span>
        </button>
      </div>
    </form>
  );
}
