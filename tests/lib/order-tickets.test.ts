import { describe, expect, it } from "vitest";

import { parseRemembered, placeOf, remember } from "@/lib/order-tickets";

describe("remembered order tickets", () => {
  const order = { reference: "ARY-1", viewKeys: ["a", "b", "c"] };

  it("places a ticket in its order, with its neighbours", () => {
    expect(placeOf([order], "b")).toEqual({ reference: "ARY-1", number: 2, total: 3, previous: "a", next: "c" });
    expect(placeOf([order], "a")).toMatchObject({ number: 1, previous: undefined, next: "b" });
  });

  it("knows nothing of a ticket this tab never saw on its order page", () => {
    expect(placeOf([order], "z")).toBeNull();
    expect(placeOf([], "a")).toBeNull();
  });

  it("keeps the latest copy of an order first, five at most", () => {
    let list = [order];
    for (let i = 2; i <= 7; i++) list = remember(list, { reference: `ARY-${i}`, viewKeys: [`k${i}`] });
    list = remember(list, { reference: "ARY-5", viewKeys: ["new"] });
    expect(list.map((entry) => entry.reference)).toEqual(["ARY-5", "ARY-7", "ARY-6", "ARY-4", "ARY-3"]);
    expect(list[0].viewKeys).toEqual(["new"]);
  });

  it("reads back only well-formed entries", () => {
    expect(parseRemembered(JSON.stringify([order, { reference: 1 }, { reference: "x", viewKeys: [2] }]))).toEqual([
      order,
    ]);
    expect(parseRemembered("{not json")).toEqual([]);
    expect(parseRemembered(null)).toEqual([]);
  });
});
