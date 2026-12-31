import Link from "next/link";

import { SearchBox } from "@/app/search/SearchBox";
import { buttonClass } from "@/components/Button";
import { Field } from "@/components/Field";
import { SiteHeader } from "@/components/SiteHeader";

export default function NotFound() {
  return (
    <>
      <Field>
        <SiteHeader search={<SearchBox />} />
        <div className="page pt-10 pb-12">
          <h1 className="stretch-display text-xl font-extrabold tracking-[-0.025em] text-balance lg:text-2xl">
            We can&rsquo;t find that page.
          </h1>
          <p className="mt-3 max-w-[56ch] text-md text-pretty text-porcelain-2">
            The event may have ended, or the link may be missing a few characters. Demo events can
            only be seen by the visitor who made them.
          </p>
        </div>
      </Field>
      <main id="main" className="page pt-8 pb-16">
        <div className="flex flex-wrap gap-3">
          <Link href="/" className={buttonClass("primary", "lg")}>
            Try a search
          </Link>
          <Link href="/browse" className={buttonClass("outline", "lg")}>
            Browse events
          </Link>
        </div>
      </main>
    </>
  );
}
