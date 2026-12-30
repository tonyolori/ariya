import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";

import { Scanner } from "@/app/organizer/events/[id]/scan/Scanner";
import { BackLink } from "@/app/organizer/BackLink";
import { Field } from "@/components/Field";
import { SiteHeader } from "@/components/SiteHeader";
import { inkFor } from "@/lib/category-ink";
import { cardDate } from "@/lib/display-date";
import { organizerEvent } from "@/server/organizer";
import { getSession } from "@/server/sandbox";

export const metadata: Metadata = { title: "Door scanner", robots: { index: false } };

/**
 * The door: a phone at a busy entrance at night, so the whole page stays on the midnight field
 * and every answer fills the screen.
 */
export default async function ScanPage({ params }: PageProps<"/organizer/events/[id]/scan">) {
  const { id } = await params;
  const session = getSession(await cookies());
  // The ownership check comes first: counts are only read for the visitor's own event.
  const event = session ? await organizerEvent(session, id) : null;
  if (!event) notFound();

  return (
    <Field>
      <div className="flex min-h-dvh flex-col">
        <SiteHeader />
        <main id="main" className="page flex flex-1 flex-col pt-5 md:pt-7">
          <BackLink href={`/organizer/events/${event.id}`}>{event.title}</BackLink>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <h1 className="stretch-display text-xl font-extrabold tracking-[-0.025em]">Door scanner</h1>
            <p className="num text-sm font-bold" style={{ color: inkFor(event.category).light }}>
              {cardDate(event.startsAt)}
            </p>
          </div>
          <Scanner eventId={event.id} ink={inkFor(event.category).ink} initialStats={event.checkIns} />
        </main>
      </div>
    </Field>
  );
}
