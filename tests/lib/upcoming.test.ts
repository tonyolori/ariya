import { describe, expect, it } from "vitest";

import { upcomingExcept } from "@/lib/upcoming";

const events = ["a", "b", "c", "d", "e", "f"].map((id) => ({ id }));
const ids = (list: { id: string }[]) => list.map((event) => event.id);

describe("upcomingExcept", () => {
  it("leaves out the featured event and every search hit, keeping the order", () => {
    expect(ids(upcomingExcept(events, ["b", "d"], 3))).toEqual(["a", "c", "e"]);
  });

  it("still fills the grid to its count from the events after", () => {
    expect(ids(upcomingExcept(events, ["a", "b", "c"], 3))).toEqual(["d", "e", "f"]);
  });

  it("shows what there is when too few are left", () => {
    expect(ids(upcomingExcept(events, ["a", "b", "c", "d", "e"], 3))).toEqual(["f"]);
    expect(ids(upcomingExcept(events, [], 9))).toEqual(ids(events));
  });
});

describe("sold-out events", () => {
  it("come after every event still on sale, each group in its order", () => {
    const events = [
      { id: "a", soldOut: true },
      { id: "b", soldOut: false },
      { id: "c", soldOut: true },
      { id: "d", soldOut: false },
    ];
    expect(upcomingExcept(events, [], 3).map((event) => event.id)).toEqual(["b", "d", "a"]);
  });
});
