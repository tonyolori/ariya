import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";

import { EventRow } from "@/app/organizer/EventRow";
import { SoldBar } from "@/app/organizer/SoldBar";
import { buttonClass } from "@/components/Button";
import { DemoButton } from "@/components/DemoButton";
import { Field } from "@/components/Field";
import { PlusIcon } from "@/components/icons";
import { SiteHeader } from "@/components/SiteHeader";
import { LIMITS } from "@/lib/constants";
import { cssColor } from "@/lib/palette";
import { organizerEvents } from "@/server/organizer";
import { getSession, type DemoSession } from "@/server/sandbox";

export async function generateMetadata(): Promise<Metadata> {
  const signedIn = getSession(await cookies()) !== null;
  return { title: signedIn ? "Your events" : "Organizer demo", robots: { index: false } };
}

const heading = "stretch-display text-xl font-extrabold tracking-[-0.025em] text-balance lg:text-2xl";

const STEPS = [
  "See ticket sales by tier, and how many guests are in.",
  "Publish an event, then find it with AI search.",
  "Buy a test ticket and scan it in at the door.",
];

/** A made-up dashboard line, muted, so the entry page shows what the demo opens onto. */
function SampleRow() {
  const label = "text-xs font-bold text-mute";
  const figure = "num stretch-title text-md font-extrabold";
  return (
    <section aria-labelledby="sample-heading" className="rounded-card border border-dashed border-line-2 px-5 py-5">
      <h2 id="sample-heading" className="text-sm font-bold text-ink-2">
        What your dashboard looks like
      </h2>
      <div className="mt-4 grid grid-cols-3 gap-4 text-ink-2 opacity-80 md:grid-cols-[minmax(0,1fr)_10rem_9rem_9rem]">
        <div className="col-span-3 md:col-span-1">
          <p className="num text-sm font-bold text-scarlet-text">Sat 9 Jan · 20:00</p>
          <p className="stretch-title mt-0.5 text-md font-bold text-ink">Afrobeats on the Roof</p>
          <p className="text-sm text-mute">Skyline Terrace, Lekki</p>
        </div>
        <div>
          <p className={label}>Tickets sold</p>
          <p className={`${figure} mt-0.5`}>
            64<span className="font-semibold text-mute"> / 120</span>
          </p>
          <SoldBar part={64} whole={120} ink={cssColor("scarlet")} className="mt-1.5" />
        </div>
        <div>
          <p className={label}>Revenue</p>
          <p className={`${figure} mt-0.5`}>₦512,000</p>
        </div>
        <div>
          <p className={label}>Checked in</p>
          <p className={`${figure} mt-0.5`}>
            0<span className="font-semibold text-mute"> / 64</span>
          </p>
          <SoldBar part={0} whole={64} ink={cssColor("scarlet")} className="mt-1.5" />
        </div>
      </div>
      <p className="mt-4 text-sm text-mute">An example. Your demo opens with two events of its own.</p>
    </section>
  );
}

/** Without a session: what the demo is, and one button to start it. */
function DemoEntry() {
  return (
    <>
      <Field>
        <SiteHeader current="organizer" />
        <div className="page grid gap-10 pt-10 pb-12 md:pt-14 md:pb-14 lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-end lg:gap-16">
          <div>
            <h1 className={`${heading} max-w-[24ch]`}>Run your own events on Ariya, for a day.</h1>
            <p className="mt-3 max-w-[58ch] text-md text-porcelain-2">
              One click opens a private demo sandbox with two events already selling. Nobody else can
              see it, and it&rsquo;s deleted after {LIMITS.sandboxTtlHours} hours.
            </p>
            <div className="mt-7">
              <DemoButton variant="primary" size="lg" />
            </div>
          </div>
          <ol aria-label="What you can do" className="border-t border-porcelain/12">
            {STEPS.map((step, index) => (
              <li key={step} className="flex items-start gap-3.5 border-b border-porcelain/12 py-4">
                <span className="num grid size-7 shrink-0 place-items-center rounded-full border-[1.5px] border-porcelain-3 text-sm font-bold">
                  {index + 1}
                </span>
                <span className="pt-0.5 text-porcelain">{step}</span>
              </li>
            ))}
          </ol>
        </div>
      </Field>
      <main id="main" className="page pt-8 pb-16">
        <SampleRow />
        <p className="mt-8 max-w-[62ch] text-ink-2">
          No sign-up and no email address. Payments in the demo run in test mode, so no real money
          moves.{" "}
          <Link href="/browse" className="font-semibold text-ink underline decoration-ink/35 underline-offset-3 hover:decoration-current">
            Browse events first
          </Link>
        </p>
      </main>
    </>
  );
}

async function Dashboard({ session }: { session: DemoSession }) {
  const events = await organizerEvents(session);
  return (
    <>
      <Field>
        <SiteHeader current="organizer" />
        <div className="page flex flex-wrap items-end justify-between gap-x-10 gap-y-6 pt-8 pb-8 md:pt-10 md:pb-10">
          <div>
            <h1 className={heading}>Your events</h1>
            <p className="mt-2 max-w-[60ch] text-md text-pretty text-porcelain-2">
              Only you can see these. The two copied events come with made-up guests who have
              bought tickets; their doors haven&rsquo;t opened yet, so nobody is checked in.
            </p>
          </div>
          <Link href="/organizer/events/new" className={buttonClass("primary", "lg")}>
            <PlusIcon size={18} />
            Create event
          </Link>
        </div>
      </Field>

      <main id="main" className="page pt-6 pb-16">
        {events.length ? (
          <>
            <p className="num text-sm text-mute">
              {events.length} {events.length === 1 ? "event" : "events"}, soonest first
            </p>
            <ul aria-label="Your events" className="mt-3 border-t border-line">
              {events.map((event) => (
                <EventRow key={event.id} event={event} />
              ))}
            </ul>
          </>
        ) : (
          <div className="rounded-card border border-dashed border-line-2 px-5 py-8">
            <p className="text-md font-semibold">Your sandbox has no events.</p>
            <p className="mt-1 text-ink-2">Create one and it goes live straight away, only for you.</p>
            <Link href="/organizer/events/new" className={`${buttonClass("outline")} mt-4`}>
              Create event
            </Link>
          </div>
        )}
      </main>
    </>
  );
}

/** The organizer's back office: the start of the demo, or the sandbox's events. */
export default async function OrganizerPage() {
  const session = getSession(await cookies());
  return session ? <Dashboard session={session} /> : <DemoEntry />;
}
