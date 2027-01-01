import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { buttonClass } from "@/components/Button";
import { Field } from "@/components/Field";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = { title: "Organizer demo", robots: { index: false } };

const COPY = {
  // This address has started its three for the hour.
  "1": {
    heading: "You\u2019ve started several demos this hour.",
    body: "To keep the demo free for everyone, there\u2019s a limit on how many one connection can start. Try again within the hour. Everything else on Ariya works in the meantime.",
  },
  // The whole site has started its hundred for the day.
  today: {
    heading: "The demo is full for today.",
    body: "Ariya hands out a set number of organizer demos each day, and today\u2019s have all gone. Try again tomorrow. Everything else on Ariya works in the meantime.",
  },
  // Something broke while copying the demo events.
  failed: {
    heading: "The demo didn\u2019t open this time.",
    body: "Setting up your copy of the demo events went wrong on our side, and nothing was saved. Try again in a minute. Everything else on Ariya works in the meantime.",
  },
} as const;

/** Where "Try the organizer demo" lands when a demo could not be started: a limit, or a failure. */
export default async function DemoPage({ searchParams }: PageProps<"/demo">) {
  const { limited } = await searchParams;
  if (limited !== "1" && limited !== "today" && limited !== "failed") redirect("/organizer");
  const copy = COPY[limited];

  return (
    <>
      <Field>
        <SiteHeader />
        <div className="page pt-10 pb-12">
          <h1 className="stretch-display max-w-[24ch] text-xl font-extrabold tracking-[-0.025em] text-balance lg:text-2xl">
            {copy.heading}
          </h1>
          <p className="mt-3 max-w-[56ch] text-md text-pretty text-porcelain-2">{copy.body}</p>
        </div>
      </Field>
      <main id="main" className="page pt-8 pb-16">
        <div className="flex flex-wrap gap-3">
          <Link href="/" className={buttonClass("primary", "lg")}>
            Back to home
          </Link>
          <Link href="/browse" className={buttonClass("outline", "lg")}>
            Browse events
          </Link>
        </div>
      </main>
    </>
  );
}
