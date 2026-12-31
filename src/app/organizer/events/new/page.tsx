import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { BackLink } from "@/app/organizer/BackLink";
import { EventForm } from "@/app/organizer/events/new/EventForm";
import { Field } from "@/components/Field";
import { SiteHeader } from "@/components/SiteHeader";
import { getSession } from "@/server/sandbox";

export const metadata: Metadata = { title: "Create an event", robots: { index: false } };

const lagosDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" });

/** A new event for the visitor's sandbox. Without a demo session there is nowhere to put it. */
export default async function NewEventPage() {
  if (!getSession(await cookies())) redirect("/organizer");

  return (
    <>
      <Field>
        <SiteHeader current="organizer-section" />
        <div className="page pt-7 pb-9 md:pt-8 md:pb-11">
          <BackLink href="/organizer">Your events</BackLink>
          <h1 className="stretch-display mt-4 text-xl font-extrabold tracking-[-0.025em] lg:text-2xl">
            Create an event
          </h1>
          <p className="mt-2 max-w-[60ch] text-md text-porcelain-2">
            It goes live the moment you publish. Only you can see it, and AI search can find it from a
            plain description, just like the rest of Ariya.
          </p>
        </div>
      </Field>
      <main id="main" className="page pt-8 pb-16 lg:pt-10">
        <EventForm today={lagosDay.format(new Date())} />
      </main>
    </>
  );
}
