import Link from "next/link";

import { SoldBar } from "@/app/organizer/SoldBar";
import { Badge } from "@/components/Badge";
import { buttonClass } from "@/components/Button";
import { PosterCover } from "@/components/PosterArt";
import { inkFor } from "@/lib/category-ink";
import { cardDate } from "@/lib/display-date";
import { formatAmount, formatNaira } from "@/lib/format";
import type { OrganizerEvent } from "@/server/organizer";

const label = "text-xs font-bold text-mute";
const figure = "num stretch-title text-md font-extrabold";

/**
 * One event on the dashboard, read like a timetable line: cover, what and when, then tickets
 * sold, revenue and check-ins, with each tier beneath in the same columns.
 */
export function EventRow({ event }: { event: OrganizerEvent }) {
  const ink = inkFor(event.category);
  const href = `/organizer/events/${event.id}`;
  return (
    <li className="grid grid-cols-3 gap-x-4 gap-y-4 border-b border-line py-6 lg:grid-cols-[11rem_minmax(0,1fr)_12rem_9rem_8rem] lg:gap-x-7 lg:gap-y-3">
      <Link href={href} tabIndex={-1} aria-hidden="true" className="col-span-3 block lg:col-span-1 lg:row-span-2">
        <span className="block overflow-hidden rounded-control border border-line">
          <PosterCover title={event.title} category={event.category} copy className="block aspect-[10/3] w-full" />
          <span className="block h-[3px]" style={{ background: ink.css.ink }} />
        </span>
      </Link>

      <div className="col-span-3 min-w-0 lg:col-span-1">
        <p className="num text-sm font-bold" style={{ color: ink.css.text }}>
          {cardDate(event.startsAt)}
        </p>
        <h2 className="stretch-title mt-0.5 text-md font-bold tracking-[-0.005em] text-balance">
          <Link href={href} className="hover:underline hover:decoration-ink/30 hover:underline-offset-3">
            {event.title}
          </Link>
        </h2>
        <p className="mt-0.5 truncate text-sm text-mute">
          {event.venue}, {event.area}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
          {event.status === "draft" && <Badge tone="line">Draft</Badge>}
          <Link href={`${href}/scan`} className={buttonClass("outline")}>
            Scan door<span className="sr-only"> for {event.title}</span>
          </Link>
          <Link href={href} className={buttonClass("quiet")}>
            Open<span className="sr-only"> {event.title}</span>
          </Link>
        </div>
      </div>

      <div>
        <p className={label}>Tickets sold</p>
        <p className={`${figure} mt-0.5`}>
          {event.sold}
          <span className="font-semibold text-mute"> / {event.capacity}</span>
        </p>
        <SoldBar part={event.sold} whole={event.capacity} ink={ink.css.ink} className="mt-1.5" />
      </div>
      <div>
        <p className={label}>Revenue</p>
        <p className={`${figure} mt-0.5`}>{formatAmount(event.revenueKobo)}</p>
      </div>
      <div>
        <p className={label}>Checked in</p>
        <p className={`${figure} mt-0.5`}>
          {event.checkIns.checkedIn}
          <span className="font-semibold text-mute"> / {event.checkIns.sold}</span>
        </p>
        <SoldBar part={event.checkIns.checkedIn} whole={event.checkIns.sold} ink={ink.css.ink} className="mt-1.5" />
      </div>

      {/* Tier lines share the row's columns: under Tickets sold and Revenue at every width. */}
      <ul
        aria-label={`Sales by ticket for ${event.title}`}
        className="col-span-3 grid grid-cols-subgrid border-t border-line lg:col-span-4 lg:col-start-2"
      >
        {event.tiers.map((tier) => (
          <li
            key={tier.id}
            className="col-span-3 grid grid-cols-subgrid items-start gap-y-1.5 border-b border-line py-2.5 text-sm last:border-b-0 lg:col-span-4"
          >
            <span className="col-span-3 min-w-0 truncate lg:col-span-1">
              <span className="font-semibold">{tier.name}</span>
              <span className="num text-mute"> · {formatNaira(tier.priceKobo)}</span>
            </span>
            <span>
              <span className="sr-only">Sold </span>
              <span className="num font-semibold whitespace-nowrap">
                {tier.sold} / {tier.capacity}
              </span>
              <span className="num whitespace-nowrap text-mute"> · {Math.max(0, tier.capacity - tier.sold)} left</span>
              <SoldBar part={tier.sold} whole={tier.capacity} ink={ink.css.ink} className="mt-1" />
            </span>
            <span className="num font-semibold">
              <span className="sr-only">Revenue </span>
              {formatAmount(tier.revenueKobo)}
            </span>
            {/* Check-ins are counted per event, not per ticket. */}
            <span aria-hidden="true" />
          </li>
        ))}
      </ul>
    </li>
  );
}
