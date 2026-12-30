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
