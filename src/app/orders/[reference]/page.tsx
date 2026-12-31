import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { PendingRefresh } from "@/app/orders/[reference]/PendingRefresh";
import { SearchBox } from "@/app/search/SearchBox";
import { buttonClass } from "@/components/Button";
import { Field } from "@/components/Field";
import { ArrowIcon } from "@/components/icons";
import { Notice, type NoticeTone } from "@/components/Notice";
import { PosterCover } from "@/components/PosterArt";
import { SiteHeader } from "@/components/SiteHeader";
import { inkFor } from "@/lib/category-ink";
import { LIMITS } from "@/lib/constants";
import { RememberTickets } from "@/app/orders/[reference]/RememberTickets";
import { cardDate } from "@/lib/display-date";
import { formatNaira } from "@/lib/format";
import {
  emailStatusLine,
  SEED_TICKET_NOTE,
  shownEmailStatus,
  type EmailStatus,
} from "@/lib/order-status";
import { orderByReference, type OrderView } from "@/server/orders-view";
import { paymentTestMode } from "@/server/payments/test-mode";

export const metadata: Metadata = { title: "Your order", robots: { index: false } };

const HEADLINES: Record<OrderView["status"], { title: string; line: (order: OrderView) => string }> = {
  paid: {
    title: "You're in. Enjoy the night.",
    line: (order) =>
      `${order.quantity} ${order.quantity === 1 ? "ticket" : "tickets"} for ${order.event.title}.`,
  },
  pending: { title: "Confirming your payment", line: () => "This usually takes a few seconds." },
  paid_unfulfilled: {
    title: "Your hold ran out while you were paying.",
    line: (order) =>
      order.refundStatus === "failed"
        ? "We couldn't start your refund automatically. Here's what to do."
        : "Your payment is being refunded.",
  },
  failed: { title: "Your payment didn't go through", line: () => "No tickets were issued for this order." },
  expired: { title: "Your hold ran out", line: () => "No payment came through in time." },
};

function emailTone(status: EmailStatus | null): NoticeTone {
  if (status === "sent") return "success";
  if (status === "skipped_demo") return "info";
  if (status === null) return "pending";
  return "warning";
}

function Tickets({ order }: { order: OrderView }) {
  const emailStatus = shownEmailStatus(order.emailStatus, order.paidAt);
  const line =
    emailStatusLine(emailStatus, order.buyerEmail) ??
    "Your ticket email is still on its way. Your tickets are ready below either way.";
  const count = order.ticketViewKeys.length;
  return (
    <div className="space-y-5">
      <RememberTickets reference={order.reference} viewKeys={order.ticketViewKeys} />
      <div className="space-y-3">
        <Link href={`/tickets/${order.ticketViewKeys[0]}`} className={buttonClass("primary", "lg")}>
          {count === 1 ? "Show my ticket" : "Show my tickets"}
          <ArrowIcon size={16} />
        </Link>
        <p className="text-sm text-pretty text-mute">
          Keep this page&rsquo;s link: it brings you back to your {count === 1 ? "ticket" : "tickets"}{" "}
          any time, email or no email.
        </p>
      </div>
      <Notice tone={emailTone(emailStatus)} role="status">
        {line}
      </Notice>
      <section aria-labelledby="tickets-heading">
        <h2 id="tickets-heading" className="stretch-display text-lg font-extrabold tracking-[-0.02em]">
          Your {order.ticketViewKeys.length === 1 ? "ticket" : "tickets"}
        </h2>
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-card border border-line">
          {order.ticketViewKeys.map((viewKey, index) => (
            <li key={viewKey}>
              <Link
                href={`/tickets/${viewKey}`}
                className="group flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-paper"
              >
                <span className="num grid size-9 shrink-0 place-items-center rounded-full bg-night text-sm font-bold text-porcelain">
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">
                    Ticket {index + 1} of {order.ticketViewKeys.length}
                  </span>
                  <span className="block text-sm text-mute">
                    {order.tierName} · {order.buyerName}
                  </span>
                </span>
                <span className="flex items-center gap-1.5 text-sm font-bold">
                  Open
                  <ArrowIcon size={14} className="transition-transform duration-150 group-hover:translate-x-0.5" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** What to say when Paystack refused the refund request, so it never started. */
function RefundNotStarted({ order }: { order: OrderView }) {
  return paymentTestMode() ? (
    <>
      Paystack didn&rsquo;t accept the refund request. Payments here run in test mode, so no real
      money left your account.
    </>
  ) : (
    <>
      Paystack didn&rsquo;t accept the refund request, so it hasn&rsquo;t started. Contact Paystack
      support at <span className="font-semibold">paystack.com/help</span> with your reference,{" "}
      <span className="num font-semibold break-all">{order.reference}</span>, and they can trace the
      payment and return it.
    </>
  );
}

function StatusBody({ order }: { order: OrderView }): ReactNode {
  const eventHref = `/events/${order.event.slug}`;
  switch (order.status) {
    case "paid":
      return <Tickets order={order} />;
    case "pending":
      return <PendingRefresh />;
    case "paid_unfulfilled":
      return (
        <div className="space-y-5">
          {order.refundStatus === "failed" ? (
            <Notice tone="error" title="We couldn't start your refund automatically." role="status">
              <RefundNotStarted order={order} /> Your hold had run out before your payment arrived,
              so this order has no tickets.
            </Notice>
          ) : (
            <Notice
              tone="warning"
              title={`We've asked Paystack to return the full ${formatNaira(order.amountKobo)} to you.`}
              role="status"
            >
              It goes back to the card or account you paid with. Your hold had run out before your
              payment arrived, and the tickets had gone to other buyers or the event was no longer
              on sale, so this order has no tickets.
            </Notice>
          )}
          <Link href="/browse" className={buttonClass("primary", "lg")}>
            Find another event
          </Link>
        </div>
      );
    case "failed":
      return (
        <div className="space-y-5">
          <Notice tone="error" title="No tickets were issued" role="status">
            {order.refundStatus === "failed" ? (
              <>
                Paystack reported a different amount from this order, and we couldn&rsquo;t start a
                refund automatically. <RefundNotStarted order={order} />
              </>
            ) : order.refundStatus === "requested" ? (
              <>
                Paystack reported a different amount from this order, so we&rsquo;ve asked it to
                return your payment to the card or account you paid with.
              </>
            ) : (
              <>
                Paystack didn&rsquo;t confirm this payment. If you were charged anyway, the payment
                is refunded.
              </>
            )}
          </Notice>
          <Link href={eventHref} className={buttonClass("primary", "lg")}>
            Try again
          </Link>
        </div>
      );
    case "expired":
      return (
        <div className="space-y-5">
          <Notice tone="pending" title="We held your tickets for 10 minutes" role="status">
            The hold lapsed before a payment came through, so the tickets went back on sale and
            nothing was charged for this order.
          </Notice>
          <Link href={eventHref} className={buttonClass("primary", "lg")}>
            Start again
          </Link>
        </div>
      );
  }
}

/** Where an order stands. The reference is an unguessable capability, so it is the only key. */
export default async function OrderPage({ params }: PageProps<"/orders/[reference]">) {
  const { reference } = await params;
  const order = await orderByReference(reference);
  if (!order) notFound();
  const headline = HEADLINES[order.status];
  const ink = inkFor(order.event.category);

  return (
    <>
      <Field>
        <SiteHeader search={<SearchBox />} />
        <div className="page pt-8 pb-9 md:pt-10 md:pb-11">
          <h1 className="stretch-display text-xl font-extrabold tracking-[-0.025em] text-balance lg:text-2xl">
            {headline.title}
          </h1>
          <p className="mt-3 text-md text-pretty text-porcelain-2">{headline.line(order)}</p>
        </div>
      </Field>

      <main id="main" className="page pt-8 pb-16">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-14">
          <div>
            <StatusBody order={order} />
          </div>
          <aside aria-labelledby="summary-heading" className="lg:col-start-2">
            <div className="overflow-hidden rounded-card border border-line">
              <PosterCover
                title={order.event.title}
                category={order.event.category}
                copy={order.event.isDemo}
                className="aspect-[10/3] w-full"
              />
              <div className="border-t-[3px] px-5 pt-4 pb-5" style={{ borderTopColor: ink.css.ink }}>
                <h2 id="summary-heading" className="text-sm font-bold text-mute">
                  Order summary
                </h2>
                <p className="stretch-title mt-1.5 text-md font-bold">
                  <Link href={`/events/${order.event.slug}`} className="hover:underline hover:underline-offset-3">
                    {order.event.title}
                  </Link>
                </p>
                <p className="num mt-1 text-sm text-ink-2">{cardDate(order.event.startsAt)}</p>
                <p className="text-sm text-ink-2">
                  {order.event.venue}, {order.event.area}
                </p>
                <dl className="mt-4 space-y-1.5 border-t border-line pt-4 text-sm">
                  <div className="flex justify-between gap-4">
                    <dt className="text-mute">Tickets</dt>
                    <dd className="num font-semibold">
                      {order.quantity} × {order.tierName}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-mute">Total</dt>
                    <dd className="num font-bold">{formatNaira(order.amountKobo)}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-mute">Reference</dt>
                    <dd className="num min-w-0 text-right font-semibold [overflow-wrap:anywhere]">
                      {order.reference}
                    </dd>
                  </div>
                </dl>
                {order.event.isSeed && order.status === "paid" && (
                  <p className="mt-4 text-sm text-pretty text-mute">{SEED_TICKET_NOTE}</p>
                )}
                {order.event.isDemo && (
                  <p className="mt-4 text-sm text-mute">
                    Demo event: only you can see it. It disappears with your sandbox after{" "}
                    {LIMITS.sandboxTtlHours} hours.
                  </p>
                )}
              </div>
            </div>
          </aside>
        </div>
      </main>
    </>
  );
}
