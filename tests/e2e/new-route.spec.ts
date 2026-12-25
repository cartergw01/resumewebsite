import { expect, test } from "@playwright/test";

test("the islands are the homepage and the rooftop preview stays separate", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  // The islands are the homepage; /2.0 (their preview address) redirects
  // there and keeps its deep link.
  await page.goto("/");
  await expect(page.locator("#hero-title")).toHaveText("Carter Wang");
  // Opening view, Work, Writing, Projects, and the closing Say hi view.
  await expect(page.locator("[data-island-scene]")).toHaveCount(5);
  await expect(page.locator('[data-overview][class~="undefined"]')).toHaveCount(0);
  await expect(page.locator(".cosmic-hero")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Primary navigation" })).toHaveCount(0);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://carterkowang.com");
  await expect(page.locator('meta[name="robots"]')).not.toHaveAttribute("content", /noindex/);

  await page.goto("/2.0#writing");
  await expect(page).toHaveURL(/:\d+\/#writing$/);
  await expect(page.locator("main[data-scene]")).toHaveAttribute("data-scene", "writing");

  await page.goto("/new");
  await expect(page.locator("#home-title")).toHaveText("Carter Wang");
  await expect(page.locator("[data-island-scene]")).toHaveCount(0);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://carterkowang.com/new");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

  const essays = page.getByRole("region", { name: "Essay bookshelf" }).getByRole("link");
  await expect(essays).toHaveCount(11);
  await expect(page.getByRole("list", { name: "Project gallery" }).getByRole("link")).toHaveCount(8);
  await essays.first().focus();
  await expect(essays.first()).toHaveAttribute("href", "https://carterko.substack.com/p/the-cost-of-keeping-up");
  await expect.poll(() => essays.first().locator("img").evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  const workLink = page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Work", exact: true });
  await workLink.click();
  await expect(page).toHaveURL(/\/work$/);
  await expect(page.getByRole("heading", { name: "Work", level: 1, exact: true })).toBeVisible();
  expect(pageErrors).toEqual([]);
});
