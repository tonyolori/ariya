"use client";

import { useState, type ReactNode } from "react";

import { BackLink } from "@/app/organizer/BackLink";
import { EventForm } from "@/app/organizer/events/new/EventForm";
import { Field } from "@/components/Field";

/**
 * The new-event page: the band on the field and the form beneath share one state, so once the
 * event is published the band says so instead of still asking to create one.
 */
export function NewEventScreen({ header, today }: { header: ReactNode; today: string }) {
  const [published, setPublished] = useState("");
  return (
    <>
      <Field>
        {header}
        <div className="page pt-7 pb-9 md:pt-8 md:pb-11">
          <BackLink href="/organizer">Your events</BackLink>
          <h1 className="stretch-display mt-4 text-xl font-extrabold tracking-[-0.025em] text-balance lg:text-2xl">
            {published ? "Published" : "Create an event"}
          </h1>
          <p className="mt-2 max-w-[60ch] text-md text-pretty text-porcelain-2">
            {published
              ? "It's live in your sandbox now. Find it the way an attendee would, below."
              : "It goes live the moment you publish. Only you can see it, and AI search can find it from a plain description, just like the rest of Ariya."}
          </p>
        </div>
      </Field>
      <main id="main" className="page pt-8 pb-16 lg:pt-10">
        <EventForm today={today} onPublished={setPublished} />
      </main>
    </>
  );
}
