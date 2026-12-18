import { expect, test, type Locator, type Page } from "@playwright/test";

async function clickObject(page: Page, object: Locator, touch: boolean) {
  // These targets intentionally float. Hit the visible marker, as a visitor
  // does, instead of waiting for an animated element to stop moving.
  await expect(object).toBeVisible();
  const pin = await object.evaluate(node => {
    const box = node.querySelector("span")!.getBoundingClientRect();
    return { x: box.x, y: box.y };
  });
  if (touch) await page.touchscreen.tap(pin.x, pin.y);
  else await page.mouse.click(pin.x, pin.y);
}

const destinations = {
  stocker: "https://stocker-app-one.vercel.app/",
  "poker-odds": "https://poker-odds-app-pink.vercel.app/",
};

test.beforeEach(async ({ context }) => {
  // Exercise real clicks and new tabs, without depending on third-party uptime.
  for (const href of Object.values(destinations)) await context.route(href, route => route.fulfill({ contentType: "text/html", body: "<title>Project destination</title><p>Project opened.</p>" }));
});

test("every physical project object opens its own destination without leaving the workshop", async ({ page, isMobile }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/#projects");
  await expect(page.locator("main[data-scene]")).toHaveAttribute("data-scene", "projects");
  const objects = page.locator("#projects [data-workshop-object]");
  await expect(objects).toHaveCount(3);
  // The Taipei Guide map and Night night Ko clock were taken off the bench.
  await expect(page.locator('[data-workshop-object="taipei-guide"], [data-workshop-object="night-night-ko"]')).toHaveCount(0);
  await expect(page.locator('[data-workshop-object="taipei-flix"], [data-workshop-object="ikigai-timer"], [data-curio="flix-print"]')).toHaveCount(0);
  await expect(page.locator('[data-curio="run-print"]')).toHaveCount(0);
  await expect(page.locator('#projects a[href="https://886studios.com"]')).toHaveCount(0);
  await expect(page.locator("#projects [data-island-visual]")).toHaveAttribute(isMobile ? "data-lights-gl" : "data-parallax", isMobile ? "ready" : "on", { timeout: 30_000 });
  await expect(page.locator("html")).toHaveAttribute("data-rocket-transition", "idle");
  for (const [id, href] of Object.entries(destinations)) {
    const object = page.locator(`[data-workshop-object="${id}"]`);
    await expect(object).toHaveAccessibleName(/.+\(opens in a new tab\)$/);
    // The center of each physical object must remain clickable on small screens.
    expect(await object.evaluate(node => {
      const pin = node.querySelector("span")!.getBoundingClientRect();
      return node.contains(document.elementFromPoint(pin.x, pin.y));
    }), `${id} should receive clicks at its object marker`).toBe(true);
    const popupPromise = page.waitForEvent("popup");
    await clickObject(page, object, isMobile);
    const popup = await popupPromise;
    await expect(popup).toHaveURL(href);
    await popup.close();
    await expect(page).toHaveURL(/\/#projects$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator("[data-island-stage]")).not.toHaveAttribute("data-entering");
  }
  await page.mouse.move(1, 1);
  await page.screenshot({ path: `/tmp/carter-workshop-${testInfo.project.name}.png` });
  expect(errors).toEqual([]);
});

test("objects follow the island's perspective and stay inert offstage", async ({ page, isMobile }) => {
  await page.goto("/#projects");
  const visual = page.locator("#projects [data-island-visual]");
  await expect(visual).toHaveAttribute(isMobile ? "data-lights-gl" : "data-parallax", isMobile ? "ready" : "on", { timeout: 30_000 });
  if (!isMobile) {
    const frame = (await visual.boundingBox())!;
    await page.mouse.move(frame.x + frame.width * .3, frame.y + frame.height * .3);
    await expect.poll(() => visual.locator('[data-object-position="taipei-run"]').evaluate(node => {
      const matrix = new DOMMatrix(getComputedStyle(node).transform);
      return Math.hypot(matrix.m41, matrix.m42);
    })).toBeGreaterThan(.1);
  }
  await page.getByRole("button", { name: "Show Writing island", exact: true }).click();
  await expect(page.locator("#projects")).toHaveAttribute("inert", "");
  const poker = page.getByRole("link", { name: "Poker Odds Calculator (opens in a new tab)", exact: true });
  await expect(poker).toHaveCount(0);
  // Finish the existing flight before changing the OS motion preference.
  await expect(page.locator("[data-island-stage]")).not.toHaveAttribute("data-navigating", "true");
  await expect(page.locator("[data-island-stage]")).not.toHaveAttribute("data-travelling", "true");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Show Projects island", exact: true }).click();
  await expect(page.locator("main[data-scene]")).toHaveAttribute("data-scene", "projects");
  await expect(poker).toBeVisible();
  await poker.focus();
  const popupPromise = page.waitForEvent("popup");
  await page.keyboard.press("Enter");
  const popup = await popupPromise;
  await expect(popup).toHaveURL(destinations["poker-odds"]);
  await popup.close();
  await expect(page.locator("[data-island-stage]")).not.toHaveAttribute("data-overlay");
  await expect(page.locator("main[data-scene]")).toHaveAttribute("data-scene", "projects");
  await page.locator("#projects-heading a").click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.locator("[data-project-shot]")).toHaveCount(8);
});
