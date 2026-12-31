"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent } from "react";

import { Button, buttonClass } from "@/components/Button";
import { MinusIcon, PlusIcon } from "@/components/icons";
import { Notice } from "@/components/Notice";
import {
  admitsFromName,
  buyerErrors,
  checkoutTotal,
  maxQuantity,
  tierAvailability,
  type BuyerErrors,
} from "@/lib/availability-label";
import { LIMITS } from "@/lib/constants";
import { formatNaira } from "@/lib/format";
import { inFlight } from "@/lib/in-flight";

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
export function Checkout({
  tiers,
  testCard,
  sameNightHref,
}: {
  tiers: CheckoutTier[];
  testCard: TestCard | null;
  /** Browse for the event's own night, for when it has sold out. */
  sameNightHref: string;
}) {
  const router = useRouter();
  /** Tiers the server has just said are gone, before the refreshed counts arrive. */
  const [goneIds, setGoneIds] = useState<ReadonlySet<string>>(new Set());
  const left = (tier: CheckoutTier) => (goneIds.has(tier.id) ? 0 : tier.remaining);
  const firstOpen = tiers.find((tier) => left(tier) > 0);
  const [tierId, setTierId] = useState(firstOpen?.id ?? "");
  const [quantity, setQuantity] = useState(1);
  const [buyerName, setBuyerName] = useState("");
  const [buyerEmail, setBuyerEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<BuyerErrors>({});
  const [copied, setCopied] = useState(false);
  const guard = useRef(inFlight());
  const errorRef = useRef<HTMLDivElement>(null);
  const tierListRef = useRef<HTMLUListElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const ids = {
    name: useId(),
    email: useId(),
    quantity: useId(),
    tiers: useId(),
    nameError: useId(),
    emailError: useId(),
  };

  const tier = tiers.find((candidate) => candidate.id === tierId && left(candidate) > 0);
  const max = tier ? maxQuantity(left(tier)) : 0;
  const count = Math.min(quantity, Math.max(max, 1));
  const total = tier ? tier.priceKobo * count : 0;
  const admits = tier ? admitsFromName(tier.name) : null;

  if (!firstOpen) {
    return (
      <div className="rounded-card border border-line p-5">
        <h2 className="stretch-display text-lg font-extrabold">Sold out</h2>
        <p className="mt-2 text-pretty text-ink-2">Every ticket for this event has gone.</p>
        <Link href={sameNightHref} className={`${buttonClass("outline")} mt-4`}>
          See what else is on that night
        </Link>
      </div>
    );
  }

  /** After a refusal the list is what needs attention: focus its first ticket still open. */
  function focusTierList() {
    requestAnimationFrame(() => tierListRef.current?.querySelector<HTMLInputElement>("input:not(:disabled)")?.focus());
  }

  function showError(message: string) {
    setError(message);
    requestAnimationFrame(() => errorRef.current?.focus());
  }

  async function send() {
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
        // Leaving the page: the button stays busy until Paystack (or the ticket) opens.
        window.location.assign(body.redirectUrl);
        return;
      }
      const reason = body.reason ?? body.error ?? "";
      setSubmitting(false);
      if (reason === "sold_out" || reason === "not_enough") {
        // Fetch the real counts; a tier that has gone is cleared so it can't be paid for.
        router.refresh();
        if (reason === "sold_out") {
          setGoneIds((gone) => new Set(gone).add(tierId));
          setTierId("");
          setError(REASONS.sold_out);
          focusTierList();
          return;
        }
      }
      showError(REASONS[reason] ?? FALLBACK_ERROR);
    } catch {
      setSubmitting(false);
      showError(NETWORK_ERROR);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Pay stays focusable while it works (aria-disabled), so a second press lands here: ignored.
    if (guard.current.busy || submitting) return;
    if (!tier) {
      setError("Choose a ticket first.");
      focusTierList();
      return;
    }
    const errors = buyerErrors(buyerName, buyerEmail);
    setFieldErrors(errors);
    if (errors.name || errors.email) {
      (errors.name ? nameRef : emailRef).current?.focus();
      return;
    }
    void guard.current.run(send);
  }

  const field =
    "mt-1.5 h-11 w-full rounded-control border border-line-3 bg-white px-3.5 text-base text-ink placeholder:text-mute focus:border-ink focus-visible:outline-2 focus-visible:outline-offset-1 aria-invalid:border-scarlet-text";
  const stepper =
    "grid size-10 place-items-center rounded-full border border-line-3 text-ink transition-colors hover:border-ink disabled:opacity-40 disabled:hover:border-line-3";

  async function copyCard(number: string) {
    try {
      await navigator.clipboard.writeText(number.replace(/\s/g, ""));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="rounded-card border border-line bg-white" aria-labelledby={ids.tiers}>
      <h2 id={ids.tiers} className="stretch-display px-5 pt-5 text-lg font-extrabold">
        Tickets
      </h2>
      <fieldset className="px-5">
        <legend className="sr-only">Choose a ticket</legend>
        <ul ref={tierListRef} className="mt-3 divide-y divide-line overflow-hidden rounded-control border border-line">
          {tiers.map((option) => {
            const availability = tierAvailability(left(option), option.capacity);
            const soldOut = availability.state === "sold_out";
            const groupOf = admitsFromName(option.name);
            return (
              <li key={option.id}>
                <label
                  className={`flex items-center gap-3 px-3.5 py-3 ${soldOut ? "cursor-not-allowed bg-paper" : "cursor-pointer hover:bg-paper has-checked:bg-cobalt-wash"}`}
                >
                  <input
                    type="radio"
                    name="tier"
                    value={option.id}
                    checked={option.id === tierId && !soldOut}
                    disabled={soldOut}
                    onChange={() => {
                      setTierId(option.id);
                      setError(null);
                    }}
                    className="size-4 accent-night"
                  />
                  <span className="min-w-0 flex-1">
                    <span className={`block font-semibold ${soldOut ? "text-mute" : ""}`}>{option.name}</span>
                    {groupOf && <span className="block text-sm text-mute">One ticket admits {groupOf}</span>}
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
            {admits ? "How many tickets" : "How many"}
          </span>
          <div className="flex items-center gap-2" role="group" aria-labelledby={ids.quantity}>
            <button
              type="button"
              className={stepper}
              onClick={() => setQuantity(Math.max(1, count - 1))}
              disabled={!tier || count <= 1}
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
              disabled={!tier || count >= max}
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
            ref={nameRef}
            className={field}
            value={buyerName}
            onChange={(event) => {
              setBuyerName(event.target.value);
              if (fieldErrors.name) setFieldErrors((errors) => ({ ...errors, name: undefined }));
            }}
            maxLength={LIMITS.buyerNameMaxLength}
            autoComplete="name"
            aria-invalid={fieldErrors.name ? true : undefined}
            aria-describedby={fieldErrors.name ? ids.nameError : undefined}
          />
          {fieldErrors.name && (
            <p id={ids.nameError} className="mt-1.5 text-sm font-semibold text-scarlet-text">
              {fieldErrors.name}
            </p>
          )}
        </div>
        <div>
          <label htmlFor={ids.email} className="text-sm font-semibold">
            Email for your tickets
          </label>
          <input
            id={ids.email}
            ref={emailRef}
            type="email"
            className={field}
            value={buyerEmail}
            onChange={(event) => {
              setBuyerEmail(event.target.value);
              if (fieldErrors.email) setFieldErrors((errors) => ({ ...errors, email: undefined }));
            }}
            autoComplete="email"
            inputMode="email"
            aria-invalid={fieldErrors.email ? true : undefined}
            aria-describedby={fieldErrors.email ? ids.emailError : undefined}
          />
          {fieldErrors.email && (
            <p id={ids.emailError} className="mt-1.5 text-sm font-semibold text-scarlet-text">
              {fieldErrors.email}
            </p>
          )}
        </div>

        <div className="flex items-baseline justify-between gap-4 border-t border-line pt-4">
          <span className="text-ink-2">
            {tier ? (
              <>
                <span className="num">{count}</span> × {tier.name}
                {admits && <span className="num block text-sm text-mute">Admits {admits * count} in all</span>}
              </>
            ) : (
              "No ticket chosen"
            )}
          </span>
          {tier ? (
            <span className="num stretch-title text-lg font-extrabold">{checkoutTotal(tier.priceKobo, count)}</span>
          ) : (
            <span aria-hidden="true" className="text-lg text-mute">
              —
            </span>
          )}
        </div>

        {error && (
          <Notice tone="error" role="alert" tabIndex={-1} ref={errorRef} className="focus:outline-none">
            {error}
          </Notice>
        )}

        {testCard && total > 0 && (
          <div className="rounded-control border border-dashed border-line-2 bg-paper px-4 py-3 text-sm">
            <p className="font-bold">Test mode: no real money moves</p>
            <p className="mt-1 text-pretty text-ink-2">
              You&rsquo;ll enter Paystack&rsquo;s test card on the next page. No PIN or OTP is needed.
            </p>
            <dl className="mt-2 grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-0.5">
              <dt className="text-mute">Card</dt>
              <dd className="flex flex-wrap items-center gap-x-3">
                <span className="num font-bold tracking-[0.02em]">{testCard.number}</span>
                <button
                  type="button"
                  onClick={() => void copyCard(testCard.number)}
                  className="font-semibold text-ink underline decoration-ink/35 underline-offset-3 hover:decoration-current"
                >
                  {copied ? "Copied" : "Copy"}
                  <span className="sr-only"> the card number</span>
                </button>
                <span className="sr-only" role="status">
                  {copied ? "Card number copied" : ""}
                </span>
              </dd>
              <dt className="text-mute">Expiry</dt>
              <dd className="font-semibold">{testCard.expiry}</dd>
              <dt className="text-mute">CVV</dt>
              <dd className="num font-semibold">{testCard.cvv}</dd>
            </dl>
          </div>
        )}

        <Button type="submit" size="lg" className="w-full" aria-disabled={submitting || !tier || undefined}>
          {submitting
            ? "Holding your tickets…"
            : !tier
              ? "Choose a ticket"
              : total === 0
                ? "Get free tickets"
                : `Pay ${formatNaira(total)}`}
        </Button>
        <p className="text-center text-sm text-pretty text-mute">
          We hold your tickets for {LIMITS.holdTtlMinutes} minutes while you pay.
        </p>
      </div>
    </form>
  );
}
