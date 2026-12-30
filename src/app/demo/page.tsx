import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { buttonClass } from "@/components/Button";
import { Field } from "@/components/Field";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = { title: "Organizer demo", robots: { index: false } };

/** Where "Try the organizer demo" lands when this address has started too many this hour. */
export default async function DemoPage({ searchParams }: PageProps<"/demo">) {
  const { limited } = await searchParams;
  if (limited !== "1") redirect("/organizer");

  return (
    <>
      <Field>
        <SiteHeader />
        <div className="page pt-10 pb-12">
          <h1 className="stretch-display max-w-[24ch] text-xl font-extrabold tracking-[-0.025em] text-balance lg:text-2xl">
            You&rsquo;ve started several demos this hour.
          </h1>
          <p className="mt-3 max-w-[56ch] text-md text-porcelain-2">
            To keep the demo free for everyone, there&rsquo;s a limit on how many one connection can
            start. Try again later. Everything else on Ariya works in the meantime.
          </p>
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
