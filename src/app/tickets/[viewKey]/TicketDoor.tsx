"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

import { lagosDateParts, shortDay } from "@/lib/display-date";

type Door = { checkedInAt: string | null; setCheckedInAt: (at: string | null) => void };

const DoorContext = createContext<Door | null>(null);

/**
 * When the ticket was used, shared by the QR and the panel beside it, so a check-in or an undo
 * at the door shows in both without a reload. Starts from what the server read.
 */
export function TicketDoorState({ checkedInAt, children }: { checkedInAt: string | null; children: ReactNode }) {
  const [at, setCheckedInAt] = useState(checkedInAt);
  return <DoorContext value={{ checkedInAt: at, setCheckedInAt }}>{children}</DoorContext>;
}

/** The shared door state, or null outside a ticket page. */
export const useTicketDoor = () => useContext(DoorContext);

/** "Checked in" with when, or the page's own at-the-door steps while the ticket is unused. */
export function DoorPanel({ atTheDoor }: { atTheDoor: ReactNode }) {
  const door = useTicketDoor();
  if (!door?.checkedInAt) return atTheDoor;
  const at = new Date(door.checkedInAt);
  return (
    <section>
      <h2 className="stretch-display text-lg font-extrabold">Checked in</h2>
      <p className="num mt-2 text-pretty text-ink-2">
        Scanned at the door at {lagosDateParts(at).time} on {shortDay(at)}. Enjoy the rest of the night.
      </p>
    </section>
  );
}
