"use client";

import { useId, useState, type FormEvent } from "react";

import { Button } from "@/components/Button";
import { MinusIcon, PlusIcon } from "@/components/icons";
import { Notice } from "@/components/Notice";
import { maxQuantity, tierAvailability } from "@/lib/availability-label";
import { LIMITS } from "@/lib/constants";
import { formatNaira } from "@/lib/format";

export type CheckoutTier = { id: string; name: string; priceKobo: number; capacity: number; remaining: number };

type TestCard = { number: string; expiry: string; cvv: string };

/** What placeHold and the checkout route refuse with, said so the buyer knows what to do next. */
const REASONS: Record<string, string> = {
  sold_out: "That ticket has just sold out. Pick another one, if there is one left.",
  not_enough: "There aren't that many left now. Try fewer tickets.",
  too_many_holds: `You already have ${LIMITS.maxActiveHoldsPerIp} orders waiting for payment. Finish one, or wait ${LIMITS.holdTtlMinutes} minutes for it to lapse, then try again.`,
  invalid_quantity: `Choose between 1 and ${LIMITS.maxTicketsPerOrder} tickets.`,
  invalid_buyer: `Check your name (up to ${LIMITS.buyerNameMaxLength} characters) and email address.`,
  event_unavailable: "This event isn't on sale any more.",
  daily_limit: `That's more tickets than one connection can get in a day (${LIMITS.freeTicketsPerIpPerDay} free, ${LIMITS.paidTicketsPerIpPerDay} paid). Try fewer, or come back tomorrow.`,
  payment_unavailable: "Paystack didn't answer, so nothing was charged. Try again in a minute.",
};
const FALLBACK_ERROR = "Something went wrong on our side, and nothing was charged. Try again.";
const NETWORK_ERROR = "We couldn't reach Ariya. Check your connection, then try again.";

/** Pick a tier and how many, say who the tickets are for, and go to Paystack (or straight in, if free). */
export function Checkout({ tiers, testCard }: { tiers: CheckoutTier[]; testCard: TestCard | null }) {
  const firstOpen = tiers.find((tier) => tier.remaining > 0);
  const [tierId, setTierId] = useState(firstOpen?.id ?? "");
  const [quantity, setQuantity] = useState(1);
  const [buyerName, setBuyerName] = useState("");
  const [buyerEmail, setBuyerEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = { name: useId(), email: useId(), quantity: useId(), tiers: useId() };

  const tier = tiers.find((candidate) => candidate.id === tierId);
  const max = tier ? maxQuantity(tier.remaining) : 0;
  const count = Math.min(quantity, Math.max(max, 1));
  const total = tier ? tier.priceKobo * count : 0;

  if (!firstOpen || !tier) {
    return (
      <div className="rounded-card border border-line p-5">
        <h2 className="stretch-display text-lg font-extrabold">Sold out</h2>
        <p className="mt-2 text-ink-2">Every ticket for this event has gone. Browse for something else on the same night.</p>
      </div>
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tierId, quantity: count, buyerName, buyerEmail }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        redirectUrl?: string;
        reason?: string;
        error?: string;
      };
      if (response.ok && body.redirectUrl) {
        window.location.assign(body.redirectUrl);
        return;
      }
      setError(REASONS[body.reason ?? body.error ?? ""] ?? FALLBACK_ERROR);
    } catch {
      setError(NETWORK_ERROR);
    }
    setSubmitting(false);
  }

  const field =
    "mt-1.5 h-11 w-full rounded-control border border-line-2 bg-white px-3.5 text-base text-ink placeholder:text-mute focus:border-ink focus-visible:outline-2 focus-visible:outline-offset-1";
  const stepper =
    "grid size-10 place-items-center rounded-full border border-line-2 text-ink transition-colors hover:border-ink disabled:opacity-40 disabled:hover:border-line-2";

  return (
    <form onSubmit={submit} className="rounded-card border border-line bg-white" aria-labelledby={ids.tiers}>
      <h2 id={ids.tiers} className="stretch-display px-5 pt-5 text-lg font-extrabold">
        Tickets
      </h2>
      <fieldset className="px-5">
        <legend className="sr-only">Choose a ticket</legend>
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-control border border-line">
          {tiers.map((option) => {
            const availability = tierAvailability(option.remaining, option.capacity);
            const soldOut = availability.state === "sold_out";
            return (
              <li key={option.id}>
                <label
                  className={`flex items-center gap-3 px-3.5 py-3 ${soldOut ? "cursor-not-allowed bg-paper" : "cursor-pointer hover:bg-paper has-checked:bg-cobalt-wash"}`}
                >
                  <input
                    type="radio"
                    name="tier"
                    value={option.id}
                    checked={option.id === tierId}
                    disabled={soldOut}
                    onChange={() => setTierId(option.id)}
                    className="size-4 accent-night"
                  />
                  <span className="min-w-0 flex-1">
                    <span className={`block font-semibold ${soldOut ? "text-mute" : ""}`}>{option.name}</span>
                    {availability.state !== "available" && (
                      <span className="block text-sm font-semibold text-scarlet-text">{availability.label}</span>
                    )}
                  </span>
                  <span className={`num font-bold ${soldOut ? "text-mute line-through" : ""}`}>
                    {formatNaira(option.priceKobo)}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </fieldset>

      <div className="space-y-4 p-5">
        <div className="flex items-center justify-between gap-4">
          <span id={ids.quantity} className="font-semibold">
            How many
          </span>
          <div className="flex items-center gap-2" role="group" aria-labelledby={ids.quantity}>
            <button
              type="button"
              className={stepper}
              onClick={() => setQuantity(Math.max(1, count - 1))}
              disabled={count <= 1}
              aria-label="One fewer ticket"
            >
              <MinusIcon size={16} />
            </button>
            <output className="num w-8 text-center text-md font-bold" aria-live="polite">
              {count}
            </output>
            <button
              type="button"
              className={stepper}
              onClick={() => setQuantity(Math.min(max, count + 1))}
              disabled={count >= max}
              aria-label="One more ticket"
            >
              <PlusIcon size={16} />
            </button>
          </div>
        </div>

        <div>
          <label htmlFor={ids.name} className="text-sm font-semibold">
            Name on the tickets
          </label>
          <input
            id={ids.name}
            className={field}
            value={buyerName}
            onChange={(event) => setBuyerName(event.target.value)}
            required
            maxLength={LIMITS.buyerNameMaxLength}
            autoComplete="name"
          />
        </div>
        <div>
          <label htmlFor={ids.email} className="text-sm font-semibold">
            Email for your tickets
          </label>
          <input
            id={ids.email}
            type="email"
            className={field}
            value={buyerEmail}
            onChange={(event) => setBuyerEmail(event.target.value)}
            required
            autoComplete="email"
            inputMode="email"
          />
        </div>

        <div className="flex items-baseline justify-between border-t border-line pt-4">
          <span className="text-ink-2">
            <span className="num">{count}</span> × {tier.name}
          </span>
          <span className="num stretch-title text-lg font-extrabold">{formatNaira(total)}</span>
        </div>

        {error && (
          <Notice tone="error" role="alert">
            {error}
          </Notice>
        )}

        <Button type="submit" size="lg" className="w-full" disabled={submitting}>
          {submitting ? "Holding your tickets…" : total === 0 ? "Get free tickets" : `Pay ${formatNaira(total)}`}
        </Button>
        <p className="text-center text-sm text-mute">
          We hold your tickets for {LIMITS.holdTtlMinutes} minutes while you pay.
        </p>

        {testCard && total > 0 && (
          <div className="rounded-control border border-dashed border-line-2 bg-paper px-4 py-3 text-sm">
            <p className="font-bold">Test mode: no real money moves</p>
            <p className="mt-1 text-ink-2">Pay with Paystack&rsquo;s test card. No PIN or OTP is needed.</p>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5">
              <dt className="text-mute">Card</dt>
              <dd className="num font-bold tracking-[0.02em]">{testCard.number}</dd>
              <dt className="text-mute">Expiry</dt>
              <dd className="font-semibold">{testCard.expiry}</dd>
              <dt className="text-mute">CVV</dt>
              <dd className="num font-semibold">{testCard.cvv}</dd>
            </dl>
          </div>
        )}
      </div>
    </form>
  );
}
