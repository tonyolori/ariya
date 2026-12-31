/**
 * The order page remembers its tickets in this browser tab (sessionStorage), so a ticket opened
 * from it can say "Ticket 2 of 3" and link on and back. Only the buyer's own tab has the list:
 * a ticket link shared with a guest shows that ticket alone, never the order or the others.
 */
export type RememberedOrder = { reference: string; viewKeys: string[] };

export const ORDER_TICKETS_KEY = "ariya:order-tickets";
const KEEP = 5;

export function parseRemembered(raw: string | null): RememberedOrder[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.filter(
      (entry): entry is RememberedOrder =>
        typeof entry?.reference === "string" &&
        Array.isArray(entry.viewKeys) &&
        entry.viewKeys.every((key: unknown) => typeof key === "string"),
    );
  } catch {
    return [];
  }
}

/** The list with `order` first, replacing any earlier copy, at most five orders kept. */
export function remember(list: RememberedOrder[], order: RememberedOrder): RememberedOrder[] {
  return [order, ...list.filter((entry) => entry.reference !== order.reference)].slice(0, KEEP);
}

export type TicketPlace = {
  reference: string;
  /** 1-based. */
  number: number;
  total: number;
  previous?: string;
  next?: string;
};

export function placeOf(list: RememberedOrder[], viewKey: string): TicketPlace | null {
  for (const { reference, viewKeys } of list) {
    const index = viewKeys.indexOf(viewKey);
    if (index < 0) continue;
    return {
      reference,
      number: index + 1,
      total: viewKeys.length,
      previous: viewKeys[index - 1],
      next: viewKeys[index + 1],
    };
  }
  return null;
}
