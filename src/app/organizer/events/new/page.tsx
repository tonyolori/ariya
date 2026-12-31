import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { NewEventScreen } from "@/app/organizer/events/new/EventScreen";
import { SiteHeader } from "@/components/SiteHeader";
import { getSession } from "@/server/sandbox";

export const metadata: Metadata = { title: "Create an event", robots: { index: false } };

const lagosDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" });

/** A new event for the visitor's sandbox. Without a demo session there is nowhere to put it. */
export default async function NewEventPage() {
  if (!getSession(await cookies())) redirect("/organizer");

  return <NewEventScreen header={<SiteHeader current="organizer-section" />} today={lagosDay.format(new Date())} />;
}
