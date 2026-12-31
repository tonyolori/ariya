import Link from "next/link";

import { paymentTestModeFromProcess } from "@/server/payments/test-mode";

const link =
  "whitespace-nowrap font-semibold text-ink underline decoration-ink/35 underline-offset-3 hover:decoration-current";

export function SiteFooter() {
  const testMode = paymentTestModeFromProcess();
  return (
    <footer className="mt-auto border-t border-line">
      <div className="page flex flex-col gap-4 py-8 text-sm text-mute md:flex-row md:items-center md:justify-between">
        <p>
          <span className="stretch-wide mr-2 text-base font-extrabold tracking-[-0.03em] text-ink">
            ariya<span className="text-amber-text">.</span>
          </span>
          Events in Lagos, found the way you would describe them.
        </p>
        <p className="max-w-[60ch] md:text-right">
          Every event, venue and organizer here is made up for this demo.{" "}
          {testMode
            ? "Payments run in Paystack test mode, so no real money moves."
            : "Payments are taken by Paystack."}{" "}
          <Link href="/browse" className={link}>
            Browse events
          </Link>
          {/* The separator travels with the second link, so neither is left alone on a line. */}
          <span className="whitespace-nowrap">
            <span aria-hidden="true"> · </span>
            <Link href="/insights" className={link}>
              How search is doing
            </Link>
          </span>
        </p>
      </div>
    </footer>
  );
}
