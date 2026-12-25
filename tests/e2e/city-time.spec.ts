import { expect, test } from "@playwright/test";

test("Taipei switches between night and day, remembers it, and still enters Work", async ({ page }) => {
  await page.goto("/#work");
  const toggle = page.getByRole("switch", { name: "Taipei daylight" });
  await expect(toggle).toBeVisible();
  await expect(toggle.locator('[data-say="pull"]')).toHaveText("pull");
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  // Daylight uses the same explicit on/off control as the room lights.
  await expect(toggle).toHaveAttribute("data-time", "night");
  // The day still only loads once someone reaches for the switch.
  const day = page.locator('#work img[data-city-time="day"]');
  await expect(day).toHaveCount(0);
  await toggle.click();
  await expect(day).toHaveCount(1);
  await expect(page.locator("html")).toHaveAttribute("data-city-time", "day");
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(page).toHaveURL(/\/#work$/);
  await expect(page.getByRole("switch", { name: "Taipei daylight" })).toHaveAttribute("data-time", "day");
  // Either the day still is showing, or the depth-parallax canvas (which draws
  // the day image itself) has taken over from the stills.
  await expect.poll(() => day.evaluate(node => node.parentElement!.dataset.parallax === "on" || getComputedStyle(node).opacity === "1")).toBe(true);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-city-time", "day");
  await page.getByRole("link", { name: /^Work,/ }).click();
  await expect(page).toHaveURL(/\/work$/, { timeout: 15_000 });
  // The URL can update before WebKit finishes mounting the destination.
  await expect(page.getByRole("heading", { name: "Work", exact: true, level: 1 })).toBeVisible();
  await page.goto("/#work");
  await page.getByRole("switch", { name: "Taipei daylight" }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-city-time", "day");
});

test("a failed daylight image leaves Taipei visible at night and can be retried", async ({ page }) => {
  const day = /island-work-day-/;
  let blocked = 0;
  await page.route(day, route => { blocked++; return route.abort(); });
  await page.goto("/#work");
  const toggle = page.getByRole("switch", { name: "Taipei daylight" });
  await toggle.press("Space");
  await expect.poll(() => blocked).toBeGreaterThan(0);
  await expect(toggle).not.toHaveAttribute("aria-busy", "true");
  await expect(toggle).toHaveAttribute("data-time", "night");
  const visual = page.locator("#work [data-island-visual]");
  await expect.poll(() => visual.evaluate(node => {
    const night = node.querySelector<HTMLImageElement>("img:not([data-city-time])")!;
    const surface = node.getAttribute("data-parallax") === "on" ? node.querySelector("canvas[data-parallax-still]")! : night;
    return night.naturalWidth > 0 && getComputedStyle(surface).opacity === "1";
  })).toBe(true);
  await page.unroute(day);
  await toggle.press("Space");
  await expect(toggle).toHaveAttribute("data-time", "day");
});
