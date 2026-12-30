"use client";

import Link from "next/link";
import { useId, useState, type ReactNode } from "react";

import { buttonClass } from "@/components/Button";
import { CloseIcon, MenuIcon, SearchIcon } from "@/components/icons";

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/"
      className={`stretch-wide text-[1.625rem] leading-none font-extrabold tracking-[-0.03em] ${className}`}
    >
      ariya<span className="text-amber">.</span>
      <span className="sr-only"> home</span>
    </Link>
  );
}

/** A signed-in demo visitor: how long their sandbox has left, in words ("about 23 hours"). */
export type HeaderDemo = { timeLeft: string } | null;

/**
 * "Try the organizer demo" (a form, so the demo starts without JavaScript too), or for a visitor
 * already in one, a link back to it with the time it has left.
 */
function DemoAction({ demo, current, full = false }: { demo: HeaderDemo; current: boolean; full?: boolean }) {
  if (!demo) {
    return (
      <form action="/api/demo" method="post" className={full ? "w-full" : undefined}>
        <button type="submit" className={`${buttonClass("outline-night")} ${full ? "w-full" : ""}`}>
          Try the organizer demo
        </button>
      </form>
    );
  }
  return (
    <span className={`flex items-center gap-3 ${full ? "flex-col items-stretch" : ""}`}>
      <Link
        href="/organizer"
        aria-current={current ? "page" : undefined}
        className={`${buttonClass("outline-night")} aria-[current=page]:bg-porcelain aria-[current=page]:text-night ${full ? "w-full" : ""}`}
      >
        Your organizer demo
      </Link>
      <span className={`num text-sm text-porcelain-3 ${full ? "text-center" : "order-first"}`}>
        {demo.timeLeft.charAt(0).toUpperCase() + demo.timeLeft.slice(1)} left
      </span>
    </span>
  );
}

/**
 * The header on the midnight field. At desktop: wordmark, search, Browse and the demo. On a phone
 * it folds to the wordmark, a search toggle and a menu; `searchOpen` keeps the search row out.
 * Render it through `SiteHeader`, which reads the visitor's demo session on the server.
 */
export function SiteHeaderBar({
  search,
  searchOpen = false,
  demo,
  current,
}: {
  search?: ReactNode;
  searchOpen?: boolean;
  demo: HeaderDemo;
  /** The page is the organizer dashboard. */
  current?: "organizer";
}) {
  const [showSearch, setShowSearch] = useState(searchOpen);
  const [showMenu, setShowMenu] = useState(false);
  const searchId = useId();
  const menuId = useId();

  const iconButton =
    "grid size-10 place-items-center rounded-full text-porcelain transition-colors hover:bg-night-2";

  return (
    <header className="border-b border-porcelain/12">
      <div className="page flex flex-wrap items-center gap-x-10">
        <div className="flex h-16 items-center">
          <Wordmark />
        </div>
        {search && (
          <div
            id={searchId}
            className={`max-md:order-last max-md:w-full max-md:pb-3 md:max-w-160 md:flex-1 ${showSearch ? "" : "max-md:hidden"}`}
          >
            {search}
          </div>
        )}
        <nav aria-label="Main" className="ml-auto hidden items-center gap-7 font-semibold md:flex">
          <Link href="/browse" className="text-porcelain-2 transition-colors hover:text-porcelain">
            Browse
          </Link>
          <DemoAction demo={demo} current={current === "organizer"} />
        </nav>
        <div className="ml-auto flex items-center gap-1 md:hidden">
          {search && (
            <button
              type="button"
              className={iconButton}
              aria-expanded={showSearch}
              aria-controls={searchId}
              onClick={() => setShowSearch((open) => !open)}
            >
              <SearchIcon />
              <span className="sr-only">{showSearch ? "Hide search" : "Show search"}</span>
            </button>
          )}
          <button
            type="button"
            className={iconButton}
            aria-expanded={showMenu}
            aria-controls={menuId}
            onClick={() => setShowMenu((open) => !open)}
          >
            {showMenu ? <CloseIcon /> : <MenuIcon />}
            <span className="sr-only">Menu</span>
          </button>
        </div>
      </div>
      <nav id={menuId} aria-label="Menu" hidden={!showMenu} className="page pb-4 md:hidden">
        <ul className="flex flex-col gap-3 border-t border-porcelain/12 pt-4">
          <li>
            <Link href="/browse" className="flex h-10 items-center font-semibold text-porcelain">
              Browse events
            </Link>
          </li>
          <li>
            <DemoAction demo={demo} current={current === "organizer"} full />
          </li>
        </ul>
      </nav>
    </header>
  );
}
