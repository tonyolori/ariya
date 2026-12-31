"use client";

import { useEffect } from "react";

import { ORDER_TICKETS_KEY, parseRemembered, remember } from "@/lib/order-tickets";

/** Notes this order's tickets in the tab, for the ticket page's "Ticket 2 of 3" and Back links. */
export function RememberTickets({ reference, viewKeys }: { reference: string; viewKeys: string[] }) {
  const keys = viewKeys.join(",");
  useEffect(() => {
    try {
      const list = parseRemembered(sessionStorage.getItem(ORDER_TICKETS_KEY));
      sessionStorage.setItem(ORDER_TICKETS_KEY, JSON.stringify(remember(list, { reference, viewKeys: keys.split(",") })));
    } catch {
      // Storage can be off (private modes): the ticket page then shows the ticket alone.
    }
  }, [reference, keys]);
  return null;
}
