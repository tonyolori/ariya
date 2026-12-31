import { describe, expect, it } from "vitest";

import { inFlight } from "@/lib/in-flight";

describe("inFlight", () => {
  it("ignores a second press while the first is still waiting", async () => {
    const guard = inFlight();
    let calls = 0;
    let release!: () => void;
    const slow = () => {
      calls += 1;
      return new Promise<void>((resolve) => (release = resolve));
    };

    const first = guard.run(slow);
    expect(guard.busy).toBe(true);
    // A double Enter: the second press arrives before the first answer.
    expect(await guard.run(slow)).toBe(false);
    expect(calls).toBe(1);

    release();
    expect(await first).toBe(true);
    expect(guard.busy).toBe(false);
  });

  it("lets the next press through once the first has failed", async () => {
    const guard = inFlight();
    await expect(guard.run(() => Promise.reject(new Error("network")))).rejects.toThrow("network");
    expect(guard.busy).toBe(false);
    expect(await guard.run(async () => {})).toBe(true);
  });
});
