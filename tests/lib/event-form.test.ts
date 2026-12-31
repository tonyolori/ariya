import { describe, expect, it } from "vitest";

import {
  emptyEventForm,
  emptyTier,
  errorsAfterRemovingTier,
  fieldMessage,
  formFromEvent,
  toEventPayload,
  withoutFieldErrors,
  type EventForm,
} from "@/lib/event-form";

const filled = (overrides: Partial<EventForm> = {}): EventForm => ({
  ...emptyEventForm(),
  title: " Rooftop acoustic night ",
  category: "music",
  description: "Unplugged sets on a Lekki rooftop at sundown.",
  tags: "acoustic, live music, , rooftop, acoustic",
  date: "2031-03-07",
  startTime: "19:30",
  endTime: "23:00",
  venue: "The Deck",
  area: "Lekki",
  tiers: [
    { name: "Regular", price: "7,500", capacity: "120" },
    { name: "Free list", price: "0", capacity: "20" },
  ],
  ...overrides,
});

describe("toEventPayload", () => {
  it("turns the form into EventInput's shape, in kobo and Lagos time", () => {
    expect(toEventPayload(filled())).toEqual({
      title: " Rooftop acoustic night ",
      category: "music",
      description: "Unplugged sets on a Lekki rooftop at sundown.",
      tags: ["acoustic", "live music", "rooftop"],
      startsAt: "2031-03-07T18:30:00.000Z",
      endsAt: "2031-03-07T22:00:00.000Z",
      venue: "The Deck",
      area: "Lekki",
      tiers: [
        { name: "Regular", priceKobo: 750_000, capacity: 120 },
        { name: "Free list", priceKobo: 0, capacity: 20 },
      ],
    });
  });

  it("puts an end at or before the start on the next day", () => {
    const payload = toEventPayload(filled({ startTime: "22:00", endTime: "02:00" }));
    expect(payload.startsAt).toBe("2031-03-07T21:00:00.000Z");
    expect(payload.endsAt).toBe("2031-03-08T01:00:00.000Z");
  });

  it("keeps kobo for prices with pence and rounds float error away", () => {
    const [tier] = toEventPayload(filled({ tiers: [{ name: "A", price: "1234.56", capacity: "1" }] })).tiers;
    expect(tier.priceKobo).toBe(123_456);
  });

  it("sends nulls for what cannot be read, so the server names the field", () => {
    const payload = toEventPayload(
      filled({ date: "", startTime: "7pm", tiers: [{ name: "A", price: "lots", capacity: "" }] }),
    );
    expect(payload.startsAt).toBeNull();
    expect(payload.endsAt).toBeNull();
    expect(payload.tiers).toEqual([{ name: "A", priceKobo: null, capacity: null }]);
  });

  it("rejects prices with more than two decimals or a minus sign", () => {
    const prices = (price: string) =>
      toEventPayload(filled({ tiers: [{ name: "A", price, capacity: "1" }] })).tiers[0].priceKobo;
    expect(prices("1.005")).toBeNull();
    expect(prices("-5")).toBeNull();
    expect(prices("")).toBeNull();
  });
});

describe("fieldMessage", () => {
  it("has a plain message for every field EventInput can reject", () => {
    for (const path of ["title", "category", "description", "tags", "tags.2", "startsAt", "endsAt", "venue", "area", "tiers"]) {
      expect(fieldMessage(path), path).toMatch(/\w/);
    }
    expect(fieldMessage("tiers.1.priceKobo")).toBe("Enter a price from ₦0 to ₦100,000.");
    expect(fieldMessage("tiers.0.capacity")).toBe("Enter how many tickets, from 1 to 5,000.");
    expect(fieldMessage("tiers.3.name")).toBe("Name this ticket.");
  });

  it("falls back to a general line for a path it does not know", () => {
    expect(fieldMessage("somethingElse")).toBe("Check this field.");
  });
});

describe("editing", () => {
  it("shows an event in the form's own terms, Lagos time and naira", () => {
    const form = formFromEvent({
      title: "Night",
      category: "music",
      description: "x".repeat(20),
      tags: ["live", "rooftop"],
      startsAt: new Date("2031-03-07T18:30:00Z"),
      endsAt: new Date("2031-03-08T01:00:00Z"),
      venue: "The Deck",
      area: "Lekki",
      tiers: [{ id: "t1", name: "Regular", priceKobo: 750_050, capacity: 120 }],
    });
    expect(form).toMatchObject({ date: "2031-03-07", startTime: "19:30", endTime: "02:00", tags: "live, rooftop" });
    expect(form.tiers).toEqual([{ key: "tier-t1", id: "t1", name: "Regular", price: "7500.50", capacity: "120" }]);
    // And back: the end after midnight lands on the next day, the tier keeps its id.
    const payload = toEventPayload(form);
    expect(payload.endsAt).toBe("2031-03-08T01:00:00.000Z");
    expect(payload.tiers[0]).toEqual({ id: "t1", name: "Regular", priceKobo: 750_050, capacity: 120 });
  });

  it("clears a field's errors when it changes", () => {
    expect(withoutFieldErrors(["title", "tags.2", "tags", "venue"], "tags")).toEqual(["title", "venue"]);
  });

  it("moves later tickets' errors up when one is removed", () => {
    expect(errorsAfterRemovingTier(["title", "tiers.0.name", "tiers.1.price", "tiers.2.capacity", "tiers"], 1)).toEqual([
      "title",
      "tiers.0.name",
      "tiers.1.capacity",
      "tiers",
    ]);
  });

  it("gives each new ticket row its own key", () => {
    expect(emptyTier().key).not.toBe(emptyTier().key);
  });
});
