import Link from "next/link";

import { labelFor } from "@/lib/category-ink";
import { paymentTestModeFromProcess } from "@/server/payments/test-mode";

const link = "rounded-sm text-porcelain-2 transition-colors duration-200 hover:text-porcelain";
const heading = "text-xs font-bold tracking-[0.14em] text-porcelain-3 uppercase";
const FOOTER_CATEGORIES = ["music", "nightlife", "comedy", "food", "tech"] as const;

/** The midnight field again at the foot of the page, so every page opens and closes on it. */
export function SiteFooter() {
  const testMode = paymentTestModeFromProcess();
  return (
    <footer className="field field-ground mt-auto text-sm text-porcelain-2">
      <div className="page grid gap-10 py-12 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)] md:py-14">
        <div>
          <p className="stretch-wide text-xl font-extrabold tracking-[-0.03em] text-porcelain">
            ariya<span className="text-amber">.</span>
          </p>
          <p className="mt-3 max-w-[34ch] text-base text-porcelain-2">
            Events in Lagos, found the way you would describe them.
          </p>
        </div>
        <nav aria-label="Explore">
          <h2 className={heading}>Explore</h2>
          <ul className="mt-4 grid gap-2.5">
            <li>
              <Link href="/browse" className={link}>
                All events
              </Link>
            </li>
            {FOOTER_CATEGORIES.map((category) => (
              <li key={category}>
                <Link href={`/browse?category=${category}`} className={link}>
                  {labelFor(category)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label="About Ariya">
          <h2 className={heading}>About Ariya</h2>
          <ul className="mt-4 grid gap-2.5">
            <li>
              <Link href="/insights" className={link}>
                How search is doing
              </Link>
            </li>
            <li>
              <Link href="/organizer" className={link}>
                The organizer demo
              </Link>
            </li>
          </ul>
        </nav>
      </div>
      <div className="page border-t border-porcelain/10 py-6 text-xs leading-relaxed text-porcelain-3">
        <p className="max-w-[80ch]">
          Every event, venue and organizer here is made up for this demo.{" "}
          {testMode
            ? "Payments run in Paystack test mode, so no real money moves."
            : "Payments are taken by Paystack."}{" "}
          Event photos from{" "}
          <a href="https://unsplash.com" className="underline underline-offset-2 hover:text-porcelain-2">
            Unsplash
          </a>
          .
        </p>
      </div>
    </footer>
  );
}
