import { expect, test, type Page } from "@playwright/test";
import { readEssayContent } from "../../scripts/essay-content.mjs";

const transitions = { work: "work", writing: "book", projects: "workshop" } as const;
const overlays = "body > [data-work-transition], body > [data-book-transition], body > [data-workshop-transition]";

// Record the brief entry at creation, rather than racing its arrival animation.
async function recordEntries(page: Page) {
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as Window & { overviewEntries?: string[] }).overviewEntries = seen;
    new MutationObserver(() => {
      for (const kind of ["work", "book", "workshop"]) {
        if (document.querySelector(`body > [data-${kind}-transition]`) && !seen.includes(kind)) seen.push(kind);
      }
    }).observe(document.body, { childList: true });
  });
}

for (const scene of ["intro", "hello"]) {
  for (const world of ["work", "writing", "projects"] as const) {
    test(`${scene} ${world} island carries its entrance into the destination`, async ({ page, isMobile }) => {
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(scene === "intro" ? "/" : "/#hello");
      await expect(page.locator("main[data-scene]")).toHaveAttribute("data-scene", scene);
      const link = page.locator(`#${scene} [data-overview-island="${world}"]`);
      await expect.poll(() => link.locator("img").first().evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
      await recordEntries(page);
      if (isMobile) await link.tap(); else await link.click();
      await expect.poll(() => page.evaluate(() => (window as Window & { overviewEntries?: string[] }).overviewEntries)).toContain(transitions[world]);
      if (world === "work") await expect(page.locator("body > [data-work-transition]")).toHaveCount(1);
      await expect(page).toHaveURL(new RegExp(`/${world}$`), { timeout: 10_000 });
      await expect(page.locator(overlays)).toHaveCount(0);
      await expect(page.getByRole("heading", { level: 1, exact: true, name: world[0].toUpperCase() + world.slice(1) })).toBeVisible();
      if (world === "writing") {
        const { essays } = await readEssayContent();
        await expect(page.getByRole("region", { name: "Essays", exact: true }).locator("li")).toHaveCount(essays.length);
      }
      if (world === "projects") await expect(page.locator("[data-project-shot]")).toHaveCount(8);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      // Back, and Back to islands, return to the view the island was chosen
      // from, not to that island's stop further down the page.
      await page.goBack();
      await expect(page.locator("main[data-scene]")).toHaveAttribute("data-scene", scene);
      await expect(page.locator("[data-island-stage]")).not.toHaveAttribute("data-entering");
      await page.goForward();
      await expect(page).toHaveURL(new RegExp(`/${world}$`));
      await page.getByRole("link", { name: "Back to islands" }).click();
      await expect(page).toHaveURL(scene === "intro" ? /:\d+\/$/ : /\/#hello$/);
      await expect(page.locator("main[data-scene]")).toHaveAttribute("data-scene", scene);
      expect(errors).toEqual([]);
    });
  }
}

// Plain text links are links: they open their page at once, with no flight.
test("landing text links go straight to their pages", async ({ page }) => {
  for (const world of ["writing", "projects"] as const) {
    await page.goto("/");
    await expect(page.locator("main[data-scene]")).toHaveAttribute("data-scene", "intro");
    await recordEntries(page);
    await page.locator(`#intro [data-scene-copy] a[href="/${world}"]`).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`/${world}$`));
    expect(await page.evaluate(() => (window as Window & { overviewEntries?: string[] }).overviewEntries ?? [])).toEqual([]);
    await expect(page.locator(overlays)).toHaveCount(0);
  }
});

test("an immediate Work entry plays, and Escape restores the overview", async ({ page }) => {
  for (const scene of ["intro", "hello"]) {
    await page.goto(scene === "intro" ? "/" : "/#hello");
    await expect(page.locator("main[data-scene]")).toHaveAttribute("data-scene", scene);
    const link = page.locator(`#${scene} [data-overview-island="work"]`);
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("body > [data-work-transition]")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.locator(overlays)).toHaveCount(0);
    await expect(page.locator("[data-island-stage]")).not.toHaveAttribute("data-entering");
    await expect(page).toHaveURL(scene === "intro" ? /:\d+\/$/ : /#hello$/);
    await expect(link).not.toHaveAttribute("data-entering");
    await expect(page.locator(`#${scene} [data-overview-island="writing"]`)).toBeVisible();
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/work$/);
    await expect(page.locator(overlays)).toHaveCount(0);
  }
});

test("reduced-motion overview links remain direct and complete", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [scene, world] of [["intro", "work"], ["hello", "writing"], ["intro", "projects"]]) {
    await page.goto(scene === "intro" ? "/" : "/#hello");
    await expect(page.locator("main[data-scene]")).toHaveAttribute("data-scene", scene);
    const link = page.locator(`#${scene} [data-overview-island="${world}"]`);
    await expect(link).toBeVisible();
    await link.focus();
    await expect(link).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`/${world}$`));
    await expect(page.locator(overlays)).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, exact: true, name: world[0].toUpperCase() + world.slice(1) })).toBeVisible();
  }
});
