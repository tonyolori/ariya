import Link from "next/link";

import { CATEGORY_INK, CATEGORY_LABEL } from "@/lib/category-ink";
import { CATEGORIES, type Category } from "@/lib/constants";

/** Pills in the order people look for a night out. */
const ORDER: Category[] = ["music", "nightlife", "food", "comedy", "tech", "art", "sports", "family", "faith"];

/**
 * The category pills, each with its line's dot. `href` builds each pill's link; `current` marks
 * the pill for the page being shown, "all" included, and none when the page is not a listing.
 */
export function CategoryNav({
  current,
  href,
  label = "Categories",
}: {
  current?: Category | "all";
  href: (category?: Category) => string;
  label?: string;
}) {
  const pill =
    "flex h-[2.375rem] shrink-0 items-center gap-2 whitespace-nowrap rounded-pill border px-4 text-sm font-semibold transition-colors duration-150";
  const idle = "border-line-2 text-ink-2 hover:border-ink hover:text-ink";
  const on = "border-night bg-night text-porcelain";

  return (
    <nav aria-label={label} className="scroll-row -mx-5 -my-1 px-5 py-1 md:mx-0 md:-ml-1 md:px-1">
      <ul className="flex gap-2 py-px">
        <li>
          <Link href={href()} className={`${pill} ${current === "all" ? on : idle}`}
            aria-current={current === "all" ? "page" : undefined}>
            All
          </Link>
        </li>
        {ORDER.filter((category) => CATEGORIES.includes(category)).map((category) => (
          <li key={category}>
            <Link
              href={href(category)}
              className={`${pill} ${current === category ? on : idle}`}
              aria-current={current === category ? "page" : undefined}
            >
              <span
                className="size-2 shrink-0 rounded-full"
                style={{ background: CATEGORY_INK[category].css.ink }}
                aria-hidden="true"
              />
              {CATEGORY_LABEL[category]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
