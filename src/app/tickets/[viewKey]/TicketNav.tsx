"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

import { ORDER_TICKETS_KEY, parseRemembered, placeOf } from "@/lib/order-tickets";

const read = () => {
  try {
    return sessionStorage.getItem(ORDER_TICKETS_KEY);
  } catch {
    return null;
  }
};
const subscribe = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
};

const link = "font-semibold underline decoration-ink/35 underline-offset-3 hover:decoration-current";

/**
 * "Ticket 2 of 3 · Next ticket" and "Back to your order", when this tab opened the ticket from
 * its order page. A ticket link on its own, as a guest gets it, shows none of this.
 */
export function TicketNav({ viewKey }: { viewKey: string }) {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  const place = placeOf(parseRemembered(raw), viewKey);
  if (!place) return null;
  return (
    <nav aria-label="Tickets in this order" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      {place.total > 1 && (
        <span className="num text-mute">
          Ticket {place.number} of {place.total}
        </span>
      )}
      {place.previous && (
        <Link href={`/tickets/${place.previous}`} className={link}>
          Previous ticket
        </Link>
      )}
      {place.next && (
        <Link href={`/tickets/${place.next}`} className={link}>
          Next ticket
        </Link>
      )}
      <Link href={`/orders/${encodeURIComponent(place.reference)}`} className={link}>
        Back to your order
      </Link>
    </nav>
  );
}
