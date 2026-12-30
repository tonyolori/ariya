import Link from "next/link";

export function SiteFooter() {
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
          Every event, venue and organizer here is made up for this demo. Payments run in Paystack
          test mode, so no real money moves.{" "}
          <Link href="/browse" className="font-semibold text-ink underline decoration-ink/35 underline-offset-3 hover:decoration-current">
            Browse events
          </Link>
        </p>
      </div>
    </footer>
  );
}
