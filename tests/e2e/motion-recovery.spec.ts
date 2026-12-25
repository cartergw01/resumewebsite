import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Fine-pointer WebGL and live media changes.");
  // Keep the room's second image deferred until the test reaches for it.
  await page.addInitScript(() => Object.defineProperty(navigator, "connection", {
    configurable: true, value: Object.assign(new EventTarget(), { saveData: true }),
  }));
});

test("changing motion preferences starts parallax, then settles the ball and restores the still", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/#projects");
  const visual = page.locator("#projects [data-island-visual]");
  const shot = visual.locator("canvas[data-hoop-shot]");
  await expect(shot).toBeAttached();
  await expect(visual).not.toHaveAttribute("data-parallax");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(visual).toHaveAttribute("data-parallax", "on", { timeout: 30_000 });
  await page.mouse.move(80, 80);
  const shift = () => visual.evaluate((node: HTMLElement & { parallax?: { x: number } }) => node.parallax?.x ?? 0);
  await expect.poll(shift).toBeGreaterThan(.005);
  await page.locator("[data-workshop-ball]").press("Enter");
  await expect(shot).toHaveAttribute("data-hoop-shot", "flying", { timeout: 15_000 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(shot).toHaveAttribute("data-hoop-shot", "idle", { timeout: 1000 });
  await expect(visual).not.toHaveAttribute("data-net-cut");
  await expect(visual).not.toHaveAttribute("data-parallax");
  await expect(visual.locator("[data-lights-on]")).toHaveCSS("opacity", "1");
  await page.mouse.move(1200, 600);
  expect(await shift()).toBe(0);
});

test("a failed depth map leaves the study switch usable and dark fixtures at rest", async ({ page }) => {
  const hoops: string[] = [];
  page.on("request", request => { if (request.url().includes("/blender/hoop-shot-")) hoops.push(request.url()); });
  await page.route("**/blender/depth-writing-*.webp", route => route.abort());
  const failed = page.waitForEvent("requestfailed", request => request.url().includes("/blender/depth-writing-"));
  await page.goto("/#writing");
  await failed;
  await expect(page.locator("canvas[data-hoop-shot]")).toBeAttached();
  const life = page.locator('[data-island-life="writing"]');
  await expect(life).toHaveAttribute("data-live", "");
  const writes = await life.evaluate(async node => {
    let count = 0;
    const observer = new MutationObserver(records => { count += records.length; });
    observer.observe(node, { attributes: true, attributeFilter: ["data-live"] });
    for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame);
    observer.disconnect();
    return count;
  });
  expect(writes).toBe(0);
  const chain = page.getByRole("switch", { name: "study lights" });
  await chain.focus();
  const visual = page.locator("#writing [data-island-visual]");
  await visual.locator("[data-lights-off]").evaluate((node: HTMLImageElement) => node.decode());
  await expect(visual).not.toHaveAttribute("data-lights-gl", "loading");
  await chain.press("Space");
  await expect(chain).toHaveAttribute("aria-checked", "false", { timeout: 1500 });
  await expect(life).not.toHaveAttribute("data-live");
  await chain.press("Space");
  await expect(life).toHaveAttribute("data-live", "");
  expect(hoops).toEqual([]);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("roomlightsintent", { detail: "projects" })));
  await expect.poll(() => hoops).toEqual([expect.stringContaining("/hoop-shot-dark-")]);
});

test("overlapping switch intents upload the second image once", async ({ page }) => {
  await page.goto("/#writing");
  const visual = page.locator("#writing [data-island-visual]");
  await expect(visual).toHaveAttribute("data-parallax", "on", { timeout: 30_000 });
  await visual.evaluate(node => {
    const bitmap = window.createImageBitmap;
    let count = 0;
    window.createImageBitmap = (image: ImageBitmapSource, options?: ImageBitmapOptions) => {
      if (image instanceof HTMLImageElement && image.dataset.lightsOff === "writing") node.setAttribute("data-decodes", String(++count));
      return bitmap(image, options);
    };
    for (let i = 0; i < 4; i++) window.dispatchEvent(new CustomEvent("roomlightsintent", { detail: "writing" }));
  });
  await expect(visual).toHaveAttribute("data-lights-gl", "ready", { timeout: 30_000 });
  await expect(visual).toHaveAttribute("data-decodes", "1");
});

test("a later twin decode failure releases the canvas so the room can crossfade", async ({ page }) => {
  await page.goto("/#writing");
  const visual = page.locator("#writing [data-island-visual]");
  await expect(visual).toHaveAttribute("data-parallax", "on", { timeout: 30_000 });
  await page.evaluate(() => {
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = function () {
      if (this.dataset.lightsOff === "writing") return Promise.reject(new Error("Simulated decode error"));
      return decode.call(this);
    };
  });
  await page.getByRole("switch", { name: "study lights" }).press("Space");
  await expect(visual).not.toHaveAttribute("data-parallax");
  await expect(visual).not.toHaveAttribute("data-lights-gl");
  await expect(visual.locator("[data-lights-off]")).toHaveCSS("opacity", "1");
});

test("a missing dark image keeps the lit room usable and allows another pull", async ({ page }) => {
  const dark = /island-writing-dark-/;
  let blocked = 0;
  await page.route(dark, route => { blocked++; return route.abort(); });
  await page.goto("/#writing");
  const chain = page.getByRole("switch", { name: "study lights" });
  await expect(page.locator("#writing [data-island-visual]")).toHaveAttribute("data-parallax", "on", { timeout: 30_000 });
  await chain.press("Space");
  await expect.poll(() => blocked).toBeGreaterThan(0);
  await expect(chain).not.toHaveAttribute("aria-busy", "true");
  await expect(chain).toHaveAttribute("aria-checked", "true");
  await expect(page.locator('img[data-lights-on="writing"]')).toHaveCSS("opacity", "1");
  await page.unroute(dark);
  await chain.press("Space");
  await expect(chain).toHaveAttribute("aria-checked", "false");
});
