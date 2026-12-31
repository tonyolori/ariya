"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";

import { searchHref } from "@/app/search/samples";
import { PrivateBadge } from "@/components/Badge";
import { Button, buttonClass } from "@/components/Button";
import { AlertIcon, ChevronIcon, CloseIcon, PlusIcon } from "@/components/icons";
import { Notice } from "@/components/Notice";
import { PosterCover } from "@/components/PosterArt";
import { inkFor, labelFor } from "@/lib/category-ink";
import { AREAS, CATEGORIES } from "@/lib/constants";
import { cardDate } from "@/lib/display-date";
import {
  emptyEventForm,
  emptyTier,
  fieldMessage,
  MAX_TAGS,
  MAX_TIERS,
  toEventPayload,
  type EventForm as Form,
} from "@/lib/event-form";
import { formatNaira } from "@/lib/format";

type Published = { id: string; slug: string; searchQuery: string; title: string; category: string };
type Failure = "limit" | "session" | "network";

const FAILURES: Record<Failure, { title: string; body: ReactNode }> = {
  limit: {
    title: "That's today's last event",
    body: "A demo sandbox can create 10 events a day. The ones you've made are still on your dashboard.",
  },
  session: {
    title: "Your demo has ended",
    body: (
      <>
        Sandboxes last a day. <Link href="/organizer" className="font-semibold underline underline-offset-3">Start a new demo</Link> to keep going.
      </>
    ),
  },
  network: {
    title: "Couldn't publish just now",
    body: "Check your connection and press Publish again. Nothing was saved.",
  },
};

const control =
  "h-11 w-full rounded-control border border-line-2 bg-white px-3.5 text-base text-ink transition-colors duration-150 placeholder:text-mute hover:border-ink-2 focus:border-ink focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt-text aria-invalid:border-scarlet-text";
const legend = "stretch-display text-lg font-extrabold tracking-[-0.02em]";

/** The id of the input that answers for a path EventInput rejected. */
const fieldId = (base: string, path: string) => `${base}-${path.replaceAll(".", "-")}`;

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1.5 flex items-start gap-1.5 text-sm font-semibold text-scarlet-text">
      <AlertIcon size={15} className="mt-px shrink-0" />
      {message}
    </p>
  );
}

function Label({ htmlFor, children, hint }: { htmlFor: string; children: ReactNode; hint?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-semibold">
      {children}
      {hint && <span className="ml-1.5 font-normal text-mute">{hint}</span>}
    </label>
  );
}

/** How the event will sit in search and browse, drawn as the visitor types. */
function Preview({ form }: { form: Form }) {
  const title = form.title.trim();
  if (title.length < 3 || !form.category) {
    return (
      <div className="grid aspect-[4/3] place-items-center rounded-card border border-dashed border-line-2 px-6 text-center text-sm text-mute">
        Add a title and a category to see the cover Ariya draws for it.
      </div>
    );
  }
  const ink = inkFor(form.category);
  const payload = toEventPayload(form);
  const prices = payload.tiers.map((tier) => tier.priceKobo).filter((price): price is number => price !== null);
  const cheapest = prices.length ? Math.min(...prices) : null;
  return (
    <div className="overflow-hidden rounded-card border border-line bg-white">
      <PosterCover title={title} category={form.category} copy className="block h-[7.5rem] w-full" />
      <div className="border-t-[3px] px-4 pt-3.5 pb-4" style={{ borderTopColor: ink.css.ink }}>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          <p className="num text-sm font-bold" style={{ color: ink.css.text }}>
            {payload.startsAt ? cardDate(payload.startsAt) : "Date to come"}
          </p>
          <PrivateBadge />
        </div>
        <p className="stretch-title mt-1 line-clamp-2 text-md font-bold text-balance">{title}</p>
        <div className="mt-1.5 flex items-baseline justify-between gap-3 text-sm">
          <span className="min-w-0 truncate text-mute">
            {[form.venue.trim(), form.area].filter(Boolean).join(", ") || "Venue to come"}
          </span>
          {cheapest !== null && (
            <span className="num shrink-0 text-base font-bold">
              {cheapest > 0 && <small className="mr-[0.1875rem] text-xs font-semibold text-mute">from</small>}
              {formatNaira(cheapest)}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function Success({ published, onAnother }: { published: Published; onAnother: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const ink = inkFor(published.category);
  return (
    <section aria-labelledby="published-heading" className="max-w-[46rem]">
      <div className="overflow-hidden rounded-card border border-line">
        <PosterCover title={published.title} category={published.category} copy className="block aspect-[10/3] w-full" />
        <div className="border-t-[3px] px-5 pt-5 pb-6 md:px-6" style={{ borderTopColor: ink.css.ink }}>
          <h2
            id="published-heading"
            ref={heading}
            tabIndex={-1}
            className="stretch-display text-lg font-extrabold tracking-[-0.02em] text-balance focus:outline-none"
          >
            Published: {published.title}
          </h2>
          <p className="mt-2 max-w-[56ch] text-ink-2">
            It&rsquo;s live in your sandbox, in browse and in search, and only you can see it. Search for
            it the way an attendee would, in plain words:
          </p>
          <p className="mt-4 inline-flex max-w-full items-center rounded-pill border-[1.5px] border-night px-4 py-2 text-base font-semibold">
            <span className="truncate">&ldquo;{published.searchQuery}&rdquo;</span>
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-4">
            <Link href={searchHref(published.searchQuery)} className={buttonClass("primary", "lg")}>
              Find it with AI search
            </Link>
            <Link href={`/organizer/events/${published.id}`} className={buttonClass("outline")}>
              Open its sales
            </Link>
            <Link href={`/events/${published.slug}`} className={buttonClass("quiet")}>
              See the event page
            </Link>
          </div>
        </div>
      </div>
      <Button variant="quiet" className="mt-5 text-sm" onClick={onAnother}>
        Create another event
      </Button>
    </section>
  );
}

/** The new-event form: what, when, where and tickets, checked by the server's EventInput. */
export function EventForm({ today }: { today: string }) {
  const base = useId().replaceAll(":", "");
  const [form, setForm] = useState<Form>(emptyEventForm);
  const [errors, setErrors] = useState<string[]>([]);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [busy, setBusy] = useState(false);
  const [published, setPublished] = useState<Published | null>(null);
  const summary = useRef<HTMLDivElement>(null);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((current) => ({ ...current, [key]: value }));
  const setTier = (index: number, key: keyof Form["tiers"][number], value: string) =>
    setForm((current) => ({
      ...current,
      tiers: current.tiers.map((tier, at) => (at === index ? { ...tier, [key]: value } : tier)),
    }));

  /** The error for a field, or for any part of it ("tags.2" answers for "tags"). Tiers answer per row. */
  const errorFor = (path: string) =>
    errors.find((error) => error === path || (path !== "tiers" && error.startsWith(`${path}.`)));
  const invalid = (path: string) => (errorFor(path) ? true : undefined);
  const describe = (path: string, hint?: string) =>
    [errorFor(path) && fieldId(base, `${path}-error`), hint].filter(Boolean).join(" ") || undefined;
  const message = (path: string) => {
    const error = errorFor(path);
    return error ? fieldMessage(error) : undefined;
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFailure(null);
    try {
      const response = await fetch("/api/organizer/events", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(toEventPayload(form)),
      });
      const body = await response.json().catch(() => ({}));
      if (response.status === 201) {
        setErrors([]);
        setPublished({ ...body, title: form.title.trim(), category: form.category });
        window.scrollTo({ top: 0 });
        return;
      }
      if (response.status === 400 && Array.isArray(body.fields) && body.fields.length) {
        setErrors(body.fields);
        requestAnimationFrame(() => summary.current?.focus());
        return;
      }
      setErrors([]);
      setFailure(response.status === 429 ? "limit" : response.status === 401 ? "session" : "network");
    } catch {
      setFailure("network");
    } finally {
      setBusy(false);
    }
  }

  if (published) {
    return (
      <Success
        published={published}
        onAnother={() => {
          setPublished(null);
          setForm(emptyEventForm());
        }}
      />
    );
  }

  // One line per field in the summary, in form order.
  const order = ["title", "category", "description", "tags", "startsAt", "endsAt", "venue", "area", "tiers"];
  const summaryPaths = [
    ...order.filter((path) => errorFor(path)),
    ...errors.filter((error) => /^tiers\.\d+\./.test(error)),
  ];
  const linkTarget = (path: string) => {
    if (path === "category") return fieldId(base, `category-${CATEGORIES[0]}`);
    if (path === "endsAt") return fieldId(base, "endTime");
    if (path === "startsAt") return fieldId(base, form.date ? "startTime" : "date");
    if (path === "tiers") return fieldId(base, "tiers-0-name");
    return fieldId(base, path);
  };

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,42rem)_20rem] lg:justify-between">
      <form noValidate onSubmit={submit} aria-label="New event" className="min-w-0">
        {errors.length > 0 && (
          <div ref={summary} tabIndex={-1} className="mb-8 focus:outline-none" role="alert">
            <Notice tone="error" title={`Check ${summaryPaths.length === 1 ? "one thing" : `${summaryPaths.length} things`} before publishing`}>
              <ul className="mt-1 space-y-1">
                {summaryPaths.map((path) => (
                  <li key={path}>
                    <a href={`#${linkTarget(path)}`} className="font-semibold text-ink underline decoration-ink/35 underline-offset-3 hover:decoration-current">
                      {/^tiers\.\d+\./.test(path) ? `Ticket ${Number(path.split(".")[1]) + 1}: ` : ""}
                      {fieldMessage(path)}
                    </a>
                  </li>
                ))}
              </ul>
            </Notice>
          </div>
        )}
        {failure && (
          <Notice tone={failure === "network" ? "error" : "warning"} title={FAILURES[failure].title} role="alert" className="mb-8">
            {FAILURES[failure].body}
          </Notice>
        )}

        <fieldset className="space-y-5">
          <legend className={legend}>What it is</legend>
          <div>
            <Label htmlFor={fieldId(base, "title")}>Title</Label>
            <input
              id={fieldId(base, "title")}
              className={control}
              value={form.title}
              onChange={(event) => set("title", event.target.value)}
              maxLength={100}
              autoComplete="off"
              aria-invalid={invalid("title")}
              aria-describedby={describe("title")}
            />
            <FieldError id={fieldId(base, "title-error")} message={message("title")} />
          </div>

          <fieldset aria-describedby={describe("category")}>
            <legend className="mb-2 text-sm font-semibold">Category</legend>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((category) => (
                <label
                  key={category}
                  className="flex h-[2.375rem] cursor-pointer items-center gap-2 rounded-pill border border-line-2 px-4 text-sm font-semibold text-ink-2 transition-colors duration-150 hover:border-ink has-checked:border-night has-checked:bg-night has-checked:text-porcelain has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-cobalt-text"
                >
                  <input
                    id={fieldId(base, `category-${category}`)}
                    type="radio"
                    name="category"
                    value={category}
                    checked={form.category === category}
                    onChange={() => set("category", category)}
                    className="sr-only"
                  />
                  <span className="size-2 rounded-full" style={{ background: inkFor(category).css.ink }} aria-hidden="true" />
                  {labelFor(category)}
                </label>
              ))}
            </div>
            <FieldError id={fieldId(base, "category-error")} message={message("category")} />
          </fieldset>

          <div>
            <Label htmlFor={fieldId(base, "description")} hint="What's it like? Search reads this.">
              Description
            </Label>
            <textarea
              id={fieldId(base, "description")}
              className={`${control} h-auto min-h-32 py-2.5 leading-[1.5]`}
              rows={5}
              value={form.description}
              onChange={(event) => set("description", event.target.value)}
              maxLength={2000}
              aria-invalid={invalid("description")}
              aria-describedby={describe("description", fieldId(base, "description-count"))}
            />
            <p id={fieldId(base, "description-count")} className="num mt-1 text-right text-xs text-mute">
              {form.description.trim().length} / 2,000
            </p>
            <FieldError id={fieldId(base, "description-error")} message={message("description")} />
          </div>

          <div>
            <Label htmlFor={fieldId(base, "tags")} hint={`Optional, up to ${MAX_TAGS}, separated by commas`}>
              Tags
            </Label>
            <input
              id={fieldId(base, "tags")}
              className={control}
              value={form.tags}
              onChange={(event) => set("tags", event.target.value)}
              autoComplete="off"
              aria-invalid={invalid("tags")}
              aria-describedby={describe("tags")}
            />
            <FieldError id={fieldId(base, "tags-error")} message={message("tags")} />
          </div>
        </fieldset>

        <fieldset className="mt-10 space-y-5 border-t border-line pt-8">
          <legend className={`${legend} float-left w-full`}>When</legend>
          <div className="clear-both grid gap-4 sm:grid-cols-[minmax(0,1fr)_8.5rem_8.5rem]">
            <div>
              <Label htmlFor={fieldId(base, "date")}>Date</Label>
              <input
                id={fieldId(base, "date")}
                type="date"
                min={today}
                className={`${control} num`}
                value={form.date}
                onChange={(event) => set("date", event.target.value)}
                aria-invalid={invalid("startsAt")}
                aria-describedby={describe("startsAt")}
              />
            </div>
            <div>
              <Label htmlFor={fieldId(base, "startTime")}>Starts</Label>
              <input
                id={fieldId(base, "startTime")}
                type="time"
                className={`${control} num`}
                value={form.startTime}
                onChange={(event) => set("startTime", event.target.value)}
                aria-invalid={invalid("startsAt")}
                aria-describedby={describe("startsAt")}
              />
            </div>
            <div>
              <Label htmlFor={fieldId(base, "endTime")}>Ends</Label>
              <input
                id={fieldId(base, "endTime")}
                type="time"
                className={`${control} num`}
                value={form.endTime}
                onChange={(event) => set("endTime", event.target.value)}
                aria-invalid={invalid("endsAt")}
                aria-describedby={describe("endsAt", fieldId(base, "when-hint"))}
              />
            </div>
          </div>
          <div className="!mt-2">
            <p id={fieldId(base, "when-hint")} className="text-sm text-mute">
              Lagos time. If it ends after midnight, just pick the end time.
            </p>
            <FieldError id={fieldId(base, "startsAt-error")} message={message("startsAt")} />
            <FieldError id={fieldId(base, "endsAt-error")} message={message("endsAt")} />
          </div>
        </fieldset>

        <fieldset className="mt-10 border-t border-line pt-8">
          <legend className={`${legend} float-left w-full`}>Where</legend>
          <div className="clear-both grid gap-4 pt-5 sm:grid-cols-[minmax(0,1fr)_14rem]">
            <div>
              <Label htmlFor={fieldId(base, "venue")}>Venue</Label>
              <input
                id={fieldId(base, "venue")}
                className={control}
                value={form.venue}
                onChange={(event) => set("venue", event.target.value)}
                maxLength={100}
                autoComplete="off"
                aria-invalid={invalid("venue")}
                aria-describedby={describe("venue")}
              />
              <FieldError id={fieldId(base, "venue-error")} message={message("venue")} />
            </div>
            <div>
              <Label htmlFor={fieldId(base, "area")}>Area</Label>
              <div className="relative">
                <select
                  id={fieldId(base, "area")}
                  className={`${control} appearance-none pr-10`}
                  value={form.area}
                  onChange={(event) => set("area", event.target.value)}
                  aria-invalid={invalid("area")}
                  aria-describedby={describe("area")}
                >
                  <option value="">Pick an area</option>
                  {AREAS.map((area) => (
                    <option key={area} value={area}>
                      {area}
                    </option>
                  ))}
                </select>
                <ChevronIcon size={16} className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-ink-2" />
              </div>
              <FieldError id={fieldId(base, "area-error")} message={message("area")} />
            </div>
          </div>
        </fieldset>

        <fieldset className="mt-10 border-t border-line pt-8">
          <legend className={`${legend} float-left w-full`}>Tickets</legend>
          <p className="clear-both pt-1 text-sm text-mute">Up to {MAX_TIERS} kinds of ticket. A price of 0 makes it free.</p>
          <ul className="mt-4 divide-y divide-line border-y border-line">
            {form.tiers.map((tier, index) => {
              const path = (key: string) => `tiers.${index}.${key}`;
              const id = (key: string) => fieldId(base, path(key));
              return (
                <li key={index} className="py-4">
                  <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.75rem] items-start gap-x-3 gap-y-3 sm:grid-cols-[minmax(0,1fr)_8.5rem_7.5rem_2.75rem]">
                    <div className="col-span-3 sm:col-span-1">
                      <Label htmlFor={id("name")}>Ticket {index + 1}</Label>
                      <input
                        id={id("name")}
                        className={control}
                        value={tier.name}
                        onChange={(event) => setTier(index, "name", event.target.value)}
                        maxLength={50}
                        autoComplete="off"
                        aria-invalid={errors.includes(path("name")) || undefined}
                        aria-describedby={errors.includes(path("name")) ? `${id("name")}-error` : undefined}
                      />
                      {errors.includes(path("name")) && (
                        <FieldError id={`${id("name")}-error`} message={fieldMessage(path("name"))} />
                      )}
                    </div>
                    <div>
                      <Label htmlFor={id("priceKobo")}>Price</Label>
                      <div className="relative">
                        <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 font-semibold text-ink-2" aria-hidden="true">
                          ₦
                        </span>
                        <input
                          id={id("priceKobo")}
                          className={`${control} num pl-8`}
                          value={tier.price}
                          onChange={(event) => setTier(index, "price", event.target.value)}
                          inputMode="decimal"
                          autoComplete="off"
                          aria-invalid={errors.includes(path("priceKobo")) || undefined}
                          aria-describedby={errors.includes(path("priceKobo")) ? `${id("priceKobo")}-error` : undefined}
                        />
                      </div>
                      {errors.includes(path("priceKobo")) && (
                        <FieldError id={`${id("priceKobo")}-error`} message={fieldMessage(path("priceKobo"))} />
                      )}
                    </div>
                    <div>
                      <Label htmlFor={id("capacity")}>How many</Label>
                      <input
                        id={id("capacity")}
                        className={`${control} num`}
                        value={tier.capacity}
                        onChange={(event) => setTier(index, "capacity", event.target.value)}
                        inputMode="numeric"
                        autoComplete="off"
                        aria-invalid={errors.includes(path("capacity")) || undefined}
                        aria-describedby={errors.includes(path("capacity")) ? `${id("capacity")}-error` : undefined}
                      />
                      {errors.includes(path("capacity")) && (
                        <FieldError id={`${id("capacity")}-error`} message={fieldMessage(path("capacity"))} />
                      )}
                    </div>
                    {/* Level with the inputs, below their labels, whatever errors grow beneath. */}
                    <div className="pt-6">
                      {form.tiers.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setForm((current) => ({ ...current, tiers: current.tiers.filter((_, at) => at !== index) }))
                          }
                          className="grid size-11 place-items-center rounded-full text-scarlet-text transition-colors hover:bg-scarlet-wash"
                        >
                          <CloseIcon size={16} />
                          <span className="sr-only">Remove ticket {index + 1}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          {errors.includes("tiers") && (
            <FieldError id={fieldId(base, "tiers-error")} message={fieldMessage("tiers")} />
          )}
          {form.tiers.length < MAX_TIERS && (
            <Button
              variant="quiet"
              className="mt-4"
              onClick={() => setForm((current) => ({ ...current, tiers: [...current.tiers, emptyTier()] }))}
            >
              <PlusIcon size={16} />
              Add another ticket
            </Button>
          )}
        </fieldset>

        <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-line pt-8">
          <Button type="submit" size="lg" disabled={busy}>
            {busy ? "Publishing…" : "Publish event"}
          </Button>
          <p className="max-w-[34ch] text-sm text-mute" aria-live="polite">
            {busy ? "Ariya is reading it so search can find it." : "It goes live in your sandbox straight away."}
          </p>
        </div>
      </form>

      <aside aria-label="Preview" className="lg:sticky lg:top-6 lg:self-start">
        <h2 className="mb-3 text-sm font-semibold text-ink-2">How it looks in search</h2>
        <Preview form={form} />
        <p className="mt-3 text-sm text-mute">
          The cover is drawn from the title and category, the same way as every event on Ariya.
        </p>
      </aside>
    </div>
  );
}
