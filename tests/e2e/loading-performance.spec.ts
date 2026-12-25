import { expect, test } from "@playwright/test";

test("opening islands stay light while idle and only activate the visited GPU scene", async ({ page, isMobile }) => {
  const resources: string[] = [];
  page.on("request", request => resources.push(request.url()));
  await page.goto("/");
  await expect(page.locator("main[data-scene]")).toHaveAttribute("data-scene", "intro");
  // Someone reading the intro should never be moved partway into Work.
  const moved = await page.evaluate(async () => {
    let scrolled = false;
    const onScroll = () => { scrolled = true; };
    window.addEventListener("scroll", onScroll);
    await new Promise(resolve => setTimeout(resolve, 7500));
    window.removeEventListener("scroll", onScroll);
    return scrolled;
  });
  expect(moved).toBe(false);
  await expect(page.locator("[data-island-stage]")).toHaveAttribute("data-warm", "false");
  expect(resources.filter(url => /\/(?:depth-|light-|(?:flight|island)-[^/]+\.glb$)/.test(new URL(url).pathname))).toEqual([]);
  expect(resources.filter(url => /\/office\/scene-/.test(url))).toEqual([]);
  await page.getByRole("button", { name: "Show Work island" }).click();
  await expect(page.locator("main[data-scene]")).toHaveAttribute("data-scene", "work");
  if (!isMobile) await expect(page.locator("#work [data-island-visual]")).toHaveAttribute("data-parallax", "on", { timeout: 15_000 });
  await expect(page.locator('#writing [data-parallax="on"], #projects [data-parallax="on"]')).toHaveCount(0);
});

test("destination pages prefetch the islands only on navigation intent", async ({ page, isMobile }) => {
  const requests: string[] = [];
  page.on("request", request => requests.push(request.url()));
  await page.goto("/writing");
  await expect(page.getByRole("heading", { name: "Writing", exact: true })).toBeVisible();
  await page.waitForTimeout(1800);
  const homeBundle = () => requests.some(url => /\/chunks\/app\/page-[^/]+\.js/.test(url));
  expect(homeBundle()).toBe(false);
  const back = page.getByRole("link", { name: "Back to islands" });
  if (isMobile) await back.focus(); else await back.hover();
  await expect.poll(homeBundle).toBe(true);
  await back.click();
  await expect(page.locator("main[data-scene]")).toHaveAttribute("data-scene", "writing", { timeout: 15_000 });
});

test("late fonts do not move the phone intro and islands", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Font wrapping at phone widths.");
  const canMeasureShift = await page.evaluate(() => window.PerformanceObserver?.supportedEntryTypes?.includes("layout-shift"));
  test.skip(!canMeasureShift, "This browser cannot observe layout shifts.");
  test.setTimeout(45_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    const probe = window as Window & { layoutShift?: number };
    new PerformanceObserver(list => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
        if (!entry.hadRecentInput) probe.layoutShift! += entry.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
    probe.layoutShift = 0;
  });
  await page.route("**/*.woff2", async route => {
    const response = await route.fetch();
    await new Promise(resolve => setTimeout(resolve, 1200));
    await route.fulfill({ response });
  });
  for (const width of [320, 360, 375, 390, 414, 430]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(100);
    const shift = await page.evaluate(() => (window as Window & { layoutShift?: number }).layoutShift);
    expect(shift, `${width}px delayed font CLS`).toBeLessThan(.05);
  }
});

test("full island stills download in the background and swap in only once decoded", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("main[data-scene]")).toHaveAttribute("data-scene", "intro");
  for (const world of ["work", "writing", "projects"]) {
    const still = page.locator(`#${world} [data-island-visual] > img`).first();
    // Upgraded while the islands are still small on the opening view...
    await expect(still).toHaveAttribute("sizes", "(max-width: 760px) 115vw, 68vw", { timeout: 15_000 });
    // ...and from a file already in hand, so a showing island never waits on it.
    expect(await still.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  }
  await expect(page.locator("[data-island-stage]")).toHaveAttribute("data-warm", "false");
});
