import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";

import { BackLink } from "@/app/organizer/BackLink";
import { EventForm, type TierLock } from "@/app/organizer/events/new/EventForm";
import { Field } from "@/components/Field";
import { SiteHeader } from "@/components/SiteHeader";
import { formFromEvent } from "@/lib/event-form";
import { getSession, sandboxEventForEdit } from "@/server/sandbox";

export const metadata: Metadata = { title: "Edit event", robots: { index: false } };

const lagosDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" });

/** The new-event form again, filled in, for the visitor's own event. */
export default async function EditEventPage({ params }: PageProps<"/organizer/events/[id]/edit">) {
  const { id } = await params;
  const session = getSession(await cookies());
  const event = session ? await sandboxEventForEdit(session, id) : null;
  if (!event) notFound();
  const locks: Record<string, TierLock> = Object.fromEntries(
    event.tiers.map((tier) => [tier.id, { sold: tier.sold, capacity: tier.capacity, hasOrders: tier.hasOrders }]),
  );

  return (
    <>
      <Field>
        <SiteHeader current="organizer-section" />
        <div className="page pt-7 pb-9 md:pt-8 md:pb-11">
          <BackLink href={`/organizer/events/${event.id}`}>{event.title}</BackLink>
          <h1 className="stretch-display mt-4 text-xl font-extrabold tracking-[-0.025em] lg:text-2xl">Edit event</h1>
          <p className="mt-2 max-w-[60ch] text-md text-pretty text-porcelain-2">
            Changes show straight away. New words for search count toward today&rsquo;s 10, like a new event;
            ticket and time changes don&rsquo;t.
          </p>
        </div>
      </Field>
      <main id="main" className="page pt-8 pb-16 lg:pt-10">
        <EventForm today={lagosDay.format(new Date())} edit={{ eventId: event.id, initial: formFromEvent(event), locks }} />
      </main>
    </>
  );
}
