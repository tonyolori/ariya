"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { buttonClass } from "@/components/Button";
import { DemoButton } from "@/components/DemoButton";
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

/**
 * A signed-in demo visitor: how long their sandbox has left, in words ("about 23 hours"), and
 * short ("23h") for a small phone's header.
 */
export type HeaderDemo = { timeLeft: string; short: string } | null;

/** `organizer`: the dashboard itself. `organizer-section`: a page inside the organizer demo. */
export type HeaderCurrent = "organizer" | "organizer-section";

const timeLeftLabel = (demo: NonNullable<HeaderDemo>) =>
  `${demo.timeLeft.charAt(0).toUpperCase()}${demo.timeLeft.slice(1)} left`;

/**
 * "Try the organizer demo" (a form, so the demo starts without JavaScript too), or for a visitor
 * already in one, a link back to it with the time it has left.
 */
function DemoAction({
  demo,
  current,
  full = false,
}: {
  demo: HeaderDemo;
  current?: HeaderCurrent;
  full?: boolean;
}) {
  // On the organizer entry page the page's own button starts the demo; one is enough.
  if (!demo) return current ? null : <DemoButton className={full ? "w-full" : ""} />;
  return (
    <span className={`flex items-center gap-3 ${full ? "flex-col items-stretch" : ""}`}>
      <Link
        href="/organizer"
        // The dashboard is the page; any other organizer page is inside the same section.
        aria-current={current === "organizer" ? "page" : current ? "true" : undefined}
        className={`${buttonClass("outline-night")} aria-[current]:bg-porcelain aria-[current]:text-night ${full ? "w-full" : ""}`}
      >
        Your organizer demo
      </Link>
      {!full && <span className="num order-first text-sm text-porcelain-3">{timeLeftLabel(demo)}</span>}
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
  current?: HeaderCurrent;
}) {
  const [showSearch, setShowSearch] = useState(searchOpen);
  const [showMenu, setShowMenu] = useState(false);
  const searchId = useId();
  const menuId = useId();
  const menuToggle = useRef<HTMLButtonElement>(null);

  // Escape closes the menu from anywhere and hands focus back to its button.
  useEffect(() => {
    if (!showMenu) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setShowMenu(false);
      menuToggle.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [showMenu]);

  const iconButton =
    "grid size-10 place-items-center rounded-full text-porcelain transition-colors hover:bg-night-2";

  return (
    <header className="border-b border-porcelain/12">
      {/* One row at every width: the search row is the only thing that wraps under it. */}
      <div className="page flex flex-wrap items-center gap-x-4 md:gap-x-10">
        <div className="flex h-16 shrink-0 items-center">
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
          <DemoAction demo={demo} current={current} />
        </nav>
        <div className="ml-auto flex min-w-0 flex-nowrap items-center gap-1 md:hidden">
          {demo && (
            <span className="num mr-1 truncate text-sm whitespace-nowrap text-porcelain-3">
              <span className="max-[359px]:hidden">{timeLeftLabel(demo)}</span>
              <span className="min-[360px]:hidden">
                {demo.short} left<span className="sr-only"> in your demo</span>
              </span>
            </span>
          )}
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
            ref={menuToggle}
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
            <DemoAction demo={demo} current={current} full />
          </li>
        </ul>
      </nav>
    </header>
  );
}
