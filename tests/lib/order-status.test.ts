import { describe, expect, it } from "vitest";

import { emailStatusLine, maskEmail } from "@/lib/order-status";

describe("maskEmail", () => {
  it.each([
    ["ada@gmail.com", "a***@gmail.com"],
    ["a@x.co", "a***@x.co"],
    ["  Chidi.Okafor@mail.example.ng ", "C***@mail.example.ng"],
    ["no-at-sign", "***"],
    ["@domain.com", "***@domain.com"],
  ])("masks %j as %j", (email, masked) => {
    expect(maskEmail(email)).toBe(masked);
  });
});

describe("emailStatusLine", () => {
  const email = "ada@gmail.com";

  it("names the masked address when the tickets were sent", () => {
    expect(emailStatusLine("sent", email)).toBe("We've emailed your tickets to a***@gmail.com");
  });

  it.each(["skipped_limit", "failed"] as const)("asks the buyer to keep the page when %s", (status) => {
    expect(emailStatusLine(status, email)).toBe(
      "We couldn't email your tickets this time. Keep this page, or open each ticket below.",
    );
  });

  it("explains that demo tickets are never emailed", () => {
    expect(emailStatusLine("skipped_demo", email)).toBe(
      "Demo event: your tickets are right here, so no email was sent.",
    );
  });

  it("says nothing while the outcome is unknown", () => {
    expect(emailStatusLine(null, email)).toBeNull();
  });
});
