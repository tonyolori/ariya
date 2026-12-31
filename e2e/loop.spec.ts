import { expect, test } from "@playwright/test";

const TITLE = "Rooftop acoustic night";
const QUERY = "acoustic music in lekki";

/** A Lagos calendar date `days` from now, as the date input takes it. */
function lagosDate(days: number): string {
  const day = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(day);
}

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test("full loop: publish, find with search, buy, scan in once", async ({ page }) => {
  // Demo sign-in: one button, a sandbox of your own.
  await page.goto("/organizer");
  await page.getByRole("button", { name: "Try the organizer demo" }).click();
  await expect(page.getByRole("heading", { name: "Your events", level: 1 })).toBeVisible();

  // Create the event in Lekki.
  await page.getByRole("link", { name: "Create event" }).click();
  const form = page.getByRole("form", { name: "New event" });
  await form.getByLabel("Title").fill(TITLE);
  // The radio itself is visually hidden; a visitor clicks its label.
  await form.locator("label").filter({ hasText: /^Music$/ }).click();
  await expect(form.getByRole("radio", { name: "Music" })).toBeChecked();
  await form
    .getByLabel("Description")
    .fill(
      "An unplugged evening of acoustic music on a Lekki rooftop: two guitars, a cajón and the lagoon breeze.",
    );
  await form.getByLabel("Date").fill(lagosDate(7));
  await form.getByLabel("Starts").fill("19:00");
  await form.getByLabel("Ends").fill("23:00");
  await form.getByLabel("Venue").fill("Skyline Terrace");
  await form.getByLabel("Area").selectOption("Lekki");
  await form.getByLabel("Ticket 1").fill("General");
  await form.getByLabel("Price").fill("5000");
  await form.getByLabel("How many").fill("50");
  await form.getByRole("button", { name: "Publish event" }).click();

  await expect(page.getByRole("heading", { name: `Published: ${TITLE}` })).toBeVisible();
  const salesHref = await page.getByRole("link", { name: "Open its sales" }).getAttribute("href");
  expect(salesHref).toMatch(/^\/organizer\/events\/[0-9a-f-]+$/);

  // Search the way an attendee would. The fake model reads no filters, so this is the
  // hybrid keyword and vector ranking on the words alone.
  await page.goto("/");
  await page.getByRole("searchbox", { name: "Describe the night you want" }).fill(QUERY);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const results = page.getByRole("region", { name: "Search results" });
  const card = results.getByRole("article").filter({ has: page.getByRole("link", { name: TITLE }) });
  await expect(card).toBeVisible();
  await expect(card.getByText("Only you can see this")).toBeVisible();

  // Buy one ticket. The fake provider sends the buyer straight back through the callback.
  await card.getByRole("link", { name: TITLE }).click();
  await page.getByLabel("Name on the tickets").fill("Ada Okafor");
  await page.getByLabel("Email for your tickets").fill("ada@example.com");
  await page.getByRole("button", { name: "Pay ₦5,000" }).click();
  await expect(page.getByRole("heading", { name: "Your ticket" })).toBeVisible();

  await page.getByRole("link", { name: /Ticket 1 of 1/ }).click();
  await expect(page.getByRole("img", { name: "QR code to scan at the door" })).toBeVisible();

  // The scanner reads the QR's rotating token, which a demo ticket offers to copy.
  await page.getByRole("button", { name: "Copy scan code" }).click();
  await expect(page.getByText("Copied. Paste it into your door scanner")).toBeVisible();
  const token = await page.evaluate(() => navigator.clipboard.readText());
  expect(token.length).toBeGreaterThan(20);

  // At the door: the first paste lets the guest in, the second is turned away.
  await page.goto(`${salesHref}/scan`);
  const code = page.getByLabel("Paste ticket code");
  const check = page.getByRole("button", { name: "Check", exact: true });
  // What a screen reader hears; the full-screen verdict is the same words drawn large.
  const verdict = page.locator('p[aria-live="assertive"]');

  await code.fill(token);
  await check.click();
  await expect(verdict).toHaveText(/^Valid\. General · Ada Okafor\./);
  await expect(page.getByText("Valid", { exact: true })).toBeVisible();

  // The verdict holds the screen for two seconds; Escape clears it sooner.
  await page.keyboard.press("Escape");
  await expect(verdict).toHaveText("");
  await code.fill(token);
  await check.click();
  await expect(verdict).toHaveText(/^Already used\. Scanned in at /);
  await expect(page.getByText("Already used", { exact: true })).toBeVisible();
});
