"use client";

import Link from "next/link";
import { useEffect } from "react";

import { SearchBox } from "@/app/search/SearchBox";
import { Button, buttonClass } from "@/components/Button";
import { Field } from "@/components/Field";
import { Notice } from "@/components/Notice";
import { SiteHeaderBar } from "@/components/SiteHeaderBar";

/**
 * Any page that fails on the server, such as when the database can't be reached: the same
 * header and shape as the not-found page, a plain notice, and two ways on.
 */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <>
      <Field>
        {/* The sandbox cookie can't be read from here, so the header doesn't guess at a demo. */}
        <SiteHeaderBar search={<SearchBox />} demo={null} />
        <div className="page pt-10 pb-12">
          <h1 className="stretch-display text-xl font-extrabold tracking-[-0.025em] text-balance lg:text-2xl">
            This page didn&rsquo;t load.
          </h1>
          <p className="mt-3 max-w-[56ch] text-md text-pretty text-porcelain-2">
            Something went wrong on Ariya&rsquo;s side, not yours. Your tickets and orders are safe.
          </p>
        </div>
      </Field>
      <main id="main" className="page pt-8 pb-16">
        <Notice tone="error" title="We couldn't get what this page needs" role="alert" className="max-w-[56ch]">
          It&rsquo;s usually brief. Try again in a moment, or carry on with a search.
        </Notice>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button variant="primary" size="lg" onClick={() => retry()}>
            Try again
          </Button>
          <Link href="/" className={buttonClass("outline", "lg")}>
            Try a search
          </Link>
        </div>
      </main>
    </>
  );
}
