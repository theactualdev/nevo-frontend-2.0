import { expect, test } from "@playwright/test";

/**
 * /waitlist (frame 59), as a stranger meets it: it renders, it is kept out of
 * search, and nothing on the site links to it (ME-R7 is Lydia's).
 *
 * NOTHING HERE SUBMITS IT. Every POST to /me/waitlist records an entry and
 * emails the team, so the call is blocked in the browser as well, and Join is
 * never pressed.
 */
test.describe("the waitlist", () => {
  test("renders for a stranger, kept out of search, and sends nothing", async ({ page }) => {
    const sent: string[] = [];
    await page.route("**/api/v1/me/waitlist**", (route) => {
      sent.push(route.request().method());
      return route.abort();
    });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    const response = await page.goto("/waitlist");
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle("Join the waitlist - Nevo");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.getByRole("heading", { level: 1, name: "Join the waitlist" })).toBeVisible();
    await expect(page.getByLabel("Your email")).toBeVisible();
    await expect(page.getByLabel("What are you studying? (optional)")).toBeVisible();
    await expect(page.getByRole("button", { name: "Join the waitlist" })).toBeEnabled();

    expect(errors).toEqual([]);
    expect(sent).toEqual([]);
  });

  test("is not linked from the landing page", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("body")).toBeVisible();
    await expect(page.locator('a[href*="/waitlist"]')).toHaveCount(0);
  });
});
