import { expect, test, type Page } from "@playwright/test";
import { expectRocketLaunched, watchRocketLaunch } from "./rocket-launch";

// Positions are set directly, as a finger mid-drag would hold them. Touch
// screens snap natively to each stop once a gesture ends (app/globals.css),
// which would pull a set mid-flight position to a stop, so it's paused here.
async function pauseSnap(page: Page) {
  await page.evaluate(() => { document.documentElement.style.scrollSnapType = "none"; });
}

async function scrollProgress(page: Page, progress: number) {
  await pauseSnap(page);
  await page.evaluate((distance) => {
    window.scrollTo({ top: (document.documentElement.scrollHeight - innerHeight) * distance, behavior: "instant" });
  }, progress);
}

// Snap anchors are shared across the desktop and shorter mobile tracks.
const stopProgress = (index: number) => index === 0 ? 0 : index === 4 ? 1 : (index + 0.11) / 4.5;

async function expectScene(page: Page, id: string) {
  await expect(page.locator("main[data-scene]")).toHaveAttribute("data-scene", id);
  await expect(page.locator(`#${id}`)).toHaveAttribute("aria-hidden", "false");
  await expect(page.locator("[data-island-scene]:not([inert])")).toHaveCount(1);
  const current = page.locator("[data-scene-button][aria-current=step]");
  await expect(current).toHaveCount(1);
  await expect(current).toHaveAttribute("aria-controls", id);
  if (id === "hello") await expect(page.locator("[data-next-scene]")).toBeVisible();
  else await expect(page.locator("[data-next-scene]")).toBeHidden();
}

async function expectFrameFits(page: Page) {
  const bounds = await page.locator("[data-island-stage]").boundingBox();
  const viewport = page.viewportSize()!;
  expect(bounds!.y).toBeCloseTo(0, 0);
  expect(bounds!.height).toBeCloseTo(viewport.height, 0);
  expect(bounds!.width).toBeCloseTo(viewport.width, 0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.locator("[data-scene-nav]")).toBeInViewport({ ratio: 1 });
  await expect(page.locator('[data-island-scene][data-active="true"] [data-scene-copy]')).toBeInViewport({ ratio: 1 });
}

test("scroll advances and reverses three islands inside one viewport", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page).toHaveTitle("Carter Wang");
  await expect(page.getByRole("heading", { name: "Carter Wang" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Primary navigation" })).toHaveCount(0);
  await expect(page.locator("[data-island-scene]")).toHaveCount(5);

  const ids = ["intro", "work", "writing", "projects", "hello"];
  const historyLength = await page.evaluate(() => history.length);
  for (const id of ["intro", "work", "writing", "projects", "hello", "projects", "writing", "work", "intro"]) {
    await scrollProgress(page, stopProgress(ids.indexOf(id)));
    await expectScene(page, id);
    await expectFrameFits(page);
    const image = page.locator(`#${id} img`).first();
    await expect(image).toBeInViewport();
    await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true);
    await expect(page).toHaveURL(id === "intro" ? /:\d+\/$/ : new RegExp(`#${id}$`));
  }
  expect(await page.evaluate(() => history.length)).toBe(historyLength);
  expect(errors).toEqual([]);
});

test("shooting star follows the full page proportionally in both directions", async ({ page }) => {
  await page.goto("/");
  const comet = page.locator("[data-scene-comet]");
  await pauseSnap(page);

  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    await page.emulateMedia({ reducedMotion });
    for (const progress of [0, 0.25, 0.5, 0.75, 0.9, 1, 0.5, 0]) {
      await page.evaluate((fraction) => {
        window.scrollTo({ top: (document.documentElement.scrollHeight - innerHeight) * fraction, behavior: "instant" });
      }, progress);
      await expect.poll(() => comet.evaluate((star, fraction) => {
        const buttons = Array.from(document.querySelectorAll("[data-scene-stop]"));
        const stops = buttons.map(button => {
          const rect = button.getBoundingClientRect();
          return rect.left + rect.width / 2;
        });
        const resting = [0, 1.11 / 4.5, 2.11 / 4.5, 3.11 / 4.5, 1];
        const stop = fraction >= 1 ? 3 : Math.max(0, resting.findIndex(position => position > fraction) - 1);
        const mix = (fraction - resting[stop]) / (resting[stop + 1] - resting[stop]);
        const expected = stops[stop] + (stops[stop + 1] - stops[stop]) * mix;
        return Math.abs(star.getBoundingClientRect().left - expected);
      }, progress)).toBeLessThan(1);
    }

    await page.getByRole("button", { name: "Show Work island" }).click();
    for (const [world, progress] of [["Writing", 2.11 / 4.5], ["Projects", 3.11 / 4.5], ["Work", 1.11 / 4.5]] as const) {
      await page.getByRole("button", { name: `Show ${world} island` }).click();
      await expect.poll(() => page.evaluate(() => scrollY / (document.documentElement.scrollHeight - innerHeight))).toBeCloseTo(progress, 3);
      await expectScene(page, world.toLowerCase());
    }
  }
});

test("scene controls, keyboard focus, and destination links work", async ({ page, isMobile }) => {
  await page.goto("/");
  await expect(page.locator("[data-scene-nav]")).toBeVisible();
  await expect(page.getByText(/^(Scroll|Swipe up) to explore$/)).toHaveCount(0);
  const work = page.getByRole("button", { name: "Show Work island" });
  if (isMobile) await work.tap();
  else await work.click();
  await expectScene(page, "work");
  // The scene buttons stay disabled until the island track is ready; focusing
  // one before then lands nowhere, and Enter does nothing.
  const showWriting = page.getByRole("button", { name: "Show Writing island" });
  await expect(showWriting).toBeEnabled();
  await showWriting.focus();
  await page.keyboard.press("Enter");
  await expectScene(page, "writing");
  await expect(page.getByRole("link", { name: /^Writing,/ })).toBeVisible();
  await page.getByRole("button", { name: "Show Projects island" }).click();
  await expectScene(page, "projects");
  await page.getByRole("button", { name: "Say hi", exact: true }).click();
  await expectScene(page, "hello");
  await expect(page.locator("#hello").getByRole("link", { name: "Email" })).toHaveAttribute("href", "mailto:cartergw01@gmail.com");
  const back = page.getByRole("button", { name: "Back to the start" });
  await expect(back).toHaveCSS("border-radius", "0px");
  await back.click();
  await expectScene(page, "intro");
  await expect(page.locator("[data-scene-nav]")).toBeVisible();
  await work.click();
  await expectScene(page, "work");
  await showWriting.click();
  await expectScene(page, "writing");
  await page.getByRole("link", { name: /^Writing,/ }).focus();
  await watchRocketLaunch(page);
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-island-stage]")).toHaveAttribute("data-entering", "writing");
  await expectRocketLaunched(page);
  await expect(page).toHaveURL(/\/writing$/, { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Writing", exact: true })).toBeVisible();
});

test("each island zooms into its own page and owns navigation until arrival", async ({ page }) => {
  for (const world of ["Work", "Writing", "Projects"]) {
    const id = world.toLowerCase();
    await page.goto(`/#${id}`);
    await expectScene(page, id);
    await expect(page.getByRole("link", { name: /^Explore / })).toHaveCount(0);
    const island = page.getByRole("link", { name: new RegExp(`^${world},`) });
    // The entry link now sits beside the physical object buttons. Keyboard
    // activation targets it without clicking whichever prop covers its center.
    await island.press("Enter");
    await expect(page.locator("[data-island-stage]")).toHaveAttribute("data-entering", id);
    await expect.poll(() => page.locator(`#${id} [data-island-visual]`).evaluate((visual) => {
      const matrix = new DOMMatrixReadOnly(getComputedStyle(visual).transform);
      return Math.hypot(matrix.a, matrix.b);
    })).toBeGreaterThan(1.2);
    // Repeated island activation cannot restart the entry transition.
    await island.dispatchEvent("click");
    await expect(page).toHaveURL(new RegExp(`/${id}$`));
    await expect(page.locator("[data-island-stage]")).toHaveCount(0);
    await expect(page.locator("main h1")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: world, exact: true })).toHaveAttribute("aria-current", "page");
    expect(await page.evaluate(() => scrollY)).toBeLessThan(2);
  }
});

test("reduced motion enters an island without zooming", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/#projects");
  await expectScene(page, "projects");
  await page.getByRole("link", { name: /^Projects,/ }).press("Enter");
  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.locator("main h1")).toHaveText("Projects");
});

test("islands travel through the scene as solid objects and scrolling reverses the flight", async ({ page }) => {
  await page.goto("/#work");
  const work = page.locator("#work [data-scene-art]");
  await expect(work).toBeVisible();
  const start = await work.boundingBox();
  // Mid-flight between Work and Writing.
  await scrollProgress(page, 1.625 / 4.5);
  await expectScene(page, "writing");
  await expect(page.locator("#work")).toHaveCSS("opacity", "1");
  await expect(page.locator("#writing")).toHaveCSS("opacity", "1");
  await expect.poll(async () => {
    const rect = await work.boundingBox();
    return rect!.x + rect!.width / 2;
  }).toBeLessThan(start!.x + start!.width / 2 - page.viewportSize()!.width * 0.4);
  await expect.poll(() => page.locator("[data-flight-stars]").evaluate((stars) => Number(getComputedStyle(stars).opacity))).toBeGreaterThan(0.4);

  await scrollProgress(page, stopProgress(1));
  await expectScene(page, "work");
  await expect.poll(async () => (await work.boundingBox())!.x).toBeCloseTo(start!.x, 0);
  await expect(page.locator("[data-flight-stars]")).toHaveCSS("opacity", "0");
});

test("reduced motion replaces camera travel with still cuts and updates live", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  // Mid-flight between Work and Writing.
  await scrollProgress(page, 1.625 / 4.5);
  await expectScene(page, "writing");
  await expect(page.locator("#writing")).toHaveCSS("opacity", "1");
  await expect(page.locator("#writing [data-scene-art]")).toHaveCSS("transform", "none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(page.locator("#writing")).toHaveCSS("opacity", "1");
  await expect(page.locator("#work")).toHaveCSS("opacity", "1");
  await expect(page.locator("#writing [data-scene-art]")).not.toHaveCSS("transform", "none");
  await expect(page.locator("[data-flight-stars]")).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator("#writing")).toHaveCSS("opacity", "1");
  await expect(page.locator("#work")).toHaveCSS("opacity", "0");
  await expect(page.locator("[data-flight-stars]")).toBeHidden();
});

test("resize preserves the current island and compact viewports stay usable", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "A single browser covers the responsive size matrix.");
  await page.goto("/#writing");
  await expectScene(page, "writing");
  for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 568 }, { width: 844, height: 390 }, { width: 667, height: 375 }, { width: 768, height: 1024 }]) {
    await page.setViewportSize(viewport);
    await expectScene(page, "writing");
    await expectFrameFits(page);
    await page.getByRole("button", { name: "Show Work island" }).click();
    await expectScene(page, "work");
    await expectFrameFits(page);
    await page.getByRole("button", { name: "Show Writing island" }).click();
    await expectScene(page, "writing");
  }
});

test("scene controls only select worlds, including repeated activation", async ({ page, isMobile }) => {
  test.skip(isMobile, "Phones' tab bar opens the current island; see the next test.");
  await page.goto("/#writing");
  await expectScene(page, "writing");
  const tab = page.getByRole("button", { name: "Show Writing island" });
  await expect(tab).toHaveAttribute("aria-label", "Show Writing island");
  await expect(page.getByRole("button", { name: "Show Projects island" })).toHaveAttribute("aria-label", "Show Projects island");
  await tab.click();
  await tab.click();
  await expect(page).toHaveURL(/\/#writing$/);
  await expectScene(page, "writing");
  await expect(page.locator("[data-island-stage]")).not.toHaveAttribute("data-entering");
  await page.getByRole("heading", { name: "Writing", exact: true }).getByRole("link").click();
  await expect(page).toHaveURL(/\/writing$/, { timeout: 15_000 });
});

test("on phones a quick double tap only travels; tapping the arrived island's label opens it", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Tapping the current label opens its island on phones only.");
  await page.goto("/#work");
  await expectScene(page, "work");
  const tab = page.getByRole("button", { name: "Show Writing island" });
  await tab.click();
  await tab.click();
  await expectScene(page, "writing");
  await expect(page.locator("[data-island-stage]")).not.toHaveAttribute("data-entering");
  await expect(page).toHaveURL(/\/#writing$/);
  await page.getByRole("button", { name: "Show Projects island" }).click();
  await expectScene(page, "projects");
  // Once the glide has landed (a tap mid-glide only travels), the same label opens it.
  await expect(page.locator("[data-island-stage]")).not.toHaveAttribute("data-navigating");
  await expect(page.locator("[data-island-stage]")).toHaveAttribute("data-travelling", "false");
  await page.getByRole("button", { name: "Show Projects island" }).click();
  await expect(page).toHaveURL(/\/projects$/, { timeout: 15_000 });
});

test("the first crossing starts from a decoded still: the shared preview, or the full still once it's in hand", async ({ page }) => {
  await page.goto("/");
  await expect.poll(() => page.locator("#intro img").first().evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true);
  const preview = page.locator("#work [data-island-visual] img").first();
  const overview = await page.locator('#intro [data-overview-island="work"] img').evaluate((node: HTMLImageElement) => node.currentSrc);
  // The full still downloads in the background once the page is idle
  // (lib/use-still-sizes.ts) and replaces the preview only when decoded.
  expect(await preview.evaluate((node: HTMLImageElement, shared) => node.currentSrc === shared
    || (node.sizes === "(max-width: 760px) 115vw, 68vw" && node.complete && node.naturalWidth > 0), overview)).toBe(true);
  await expect(page.locator("[data-island-stage]")).toHaveAttribute("data-warm", "false");
  await page.getByRole("button", { name: "Show Work island" }).click();
  await expect(page.locator("[data-island-stage]")).toHaveAttribute("data-warm", "true", { timeout: 10_000 });
  await expectScene(page, "work");
  await expect(page.locator("#work [data-island-visual] img:not([data-city-time])")).toHaveCount(1);
  await expect(page.locator('#work [data-island-visual] img[data-city-time="day"]')).toHaveCount(0);
  await expect(page.locator("#writing [data-island-visual] img")).toHaveCount(1);
  await expect(page.locator("#projects [data-island-visual] img")).toHaveCount(1);
});

test("Escape backs out of an island approach and restores the page", async ({ page }) => {
  await page.goto("/#work");
  await expectScene(page, "work");
  await page.getByRole("link", { name: /^Work,/ }).click();
  await expect(page.locator("[data-island-stage]")).toHaveAttribute("data-entering", "work");
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-island-stage]")).not.toHaveAttribute("data-entering");
  await page.waitForTimeout(1500);
  await expect(page).toHaveURL(/\/#work$/);
  await expectScene(page, "work");
});

test("skip link and the opening islands reach content directly", async ({ page, browserName }) => {
  await page.goto("/");
  // WebKit follows the platform default: Option-Tab includes links.
  await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  // The opening islands open their pages directly.
  await page.getByRole("navigation", { name: "Islands" }).getByRole("link", { name: /^Projects,/ }).click();
  await expect(page).toHaveURL(/\/projects$/);
  // Back returns to the opening view they were chosen from.
  await page.goBack();
  await expect(page).toHaveURL(/:\d+\/$/);
  await expectScene(page, "intro");
});

test("each stop's heading enters its page like its island", async ({ page }) => {
  await page.goto("/#writing");
  await expectScene(page, "writing");
  // The landing stays simple: no example lists under the headings.
  await expect(page.locator("#writing [data-scene-copy] ul")).toHaveCount(0);
  await page.getByRole("heading", { name: "Writing", exact: true }).getByRole("link").click();
  await expect(page.locator("[data-island-stage]")).toHaveAttribute("data-entering", "writing");
  await expect(page.locator("body > [data-book-transition]")).toHaveCount(1);
  await expect(page).toHaveURL(/\/writing$/, { timeout: 15_000 });
});

test("a scroll gesture never rests between islands, and keys move one stop", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Wheel and keyboard settling need a fine pointer.");
  await page.goto("/");
  await page.mouse.move(640, 360);
  // A short flick carries the camera all the way to Work.
  await page.mouse.wheel(0, 90);
  await expectScene(page, "work");
  await expect.poll(() => page.evaluate(() => scrollY / (document.documentElement.scrollHeight - innerHeight)), { timeout: 5000 }).toBeCloseTo(1.11 / 4.5, 3);
  // A tiny nudge settles back where it was.
  await page.mouse.wheel(0, 12);
  await expect.poll(() => page.evaluate(() => scrollY / (document.documentElement.scrollHeight - innerHeight)), { timeout: 5000 }).toBeCloseTo(1.11 / 4.5, 3);
  await page.keyboard.press("ArrowDown");
  await expectScene(page, "writing");
  await page.keyboard.press("End");
  await expectScene(page, "hello");
  await page.keyboard.press("Home");
  await expectScene(page, "intro");
});


test("settled worlds survive refresh, browser Back, and the islands return link", async ({ page }) => {
  // Three full entries, reloads and history steps: ~35s on a laptop.
  test.setTimeout(90_000);
  await page.goto("/#work");
  for (const world of ["Writing", "Projects", "Work"]) {
    const id = world.toLowerCase();
    await page.getByRole("button", { name: `Show ${world} island` }).click();
    await expect(page).toHaveURL(new RegExp(`/#${id}$`));
    await expectScene(page, id);
    await page.reload();
    await expectScene(page, id);
    await page.getByRole("link", { name: new RegExp(`^${world},`) }).press("Enter");
    // Each entry plays out before the route changes: Writing lifts its
    // notebook and riffles the essays first (~4.4s), past the default wait.
    await expect(page).toHaveURL(new RegExp(`/${id}$`), { timeout: 15_000 });
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/#${id}$`));
    await expectScene(page, id);
    await page.goForward();
    await expect(page).toHaveURL(new RegExp(`/${id}$`));
    await page.getByRole("link", { name: /Back to islands/i }).click();
    await expectScene(page, id);
  }
  await page.getByRole("button", { name: "Show Writing island" }).click();
  await expect(page).toHaveURL(/#writing$/);
  await page.getByRole("button", { name: "Show Projects island" }).click();
  await expect(page).toHaveURL(/#projects$/);
  await page.getByRole("button", { name: "Say hi", exact: true }).click();
  await expect(page).toHaveURL(/#hello$/);
  await page.getByRole("button", { name: "Back to the start" }).click();
  await expect(page).toHaveURL(/:\d+\/$/);
});

test("navigation labels sit above the curved light path with comfortable targets", async ({ page }) => {
  await page.goto("/");
  for (const id of ["intro", "work", "writing", "projects", "hello"]) {
    const button = page.locator(`[data-scene-button][aria-controls="${id}"]`);
    await button.click();
    await expectScene(page, id);
    const target = await button.boundingBox();
    expect(target!.width).toBeGreaterThanOrEqual(44);
    expect(target!.height).toBeGreaterThanOrEqual(44);
    const label = (await button.locator("span").last().boundingBox())!;
    const dot = button.locator("[data-scene-stop]");
    await expect.poll(async () => {
      const [star, stop] = await Promise.all([page.locator("[data-scene-comet]").boundingBox(), dot.boundingBox()]);
      return Math.abs(star!.x - (stop!.x + stop!.width / 2));
    }).toBeLessThan(1);
    const [star, stop] = await Promise.all([page.locator("[data-scene-comet]").boundingBox(), dot.boundingBox()]);
    expect(Math.abs(star!.y - stop!.y)).toBeLessThan(1);
    expect(label.y + label.height).toBeLessThan(star!.y - 5);
    expect(Math.abs(label.x + label.width / 2 - star!.x)).toBeLessThan(1);
  }
  await expect(page.locator("[data-scene-button]")).toHaveCount(5);
});

test("the comet trail stretches with travel, settles, and reverses without moving the head on hover", async ({ page, isMobile }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "connection", { configurable: true, value: Object.assign(new EventTarget(), { saveData: true }) }));
  await page.goto("/#writing");
  const comet = page.locator("[data-scene-comet]");
  const tail = page.locator("[data-comet-tail]").last();
  await expect(comet).toHaveAttribute("data-moving", "false");
  const rest = (await tail.boundingBox())!.width;
  // A quick scroll stretches the wake. The existing proportional-progress test
  // separately checks that this extra motion never delays the actual head.
  await page.evaluate(() => scrollBy({ top: innerHeight * .5, behavior: "instant" }));
  await expect(comet).toHaveAttribute("data-direction", "forward");
  await expect.poll(async () => (await tail.boundingBox())!.width, { intervals: [20, 40, 80] }).toBeGreaterThan(rest + 12);
  await expect(comet).toHaveAttribute("data-moving", "false");
  expect(Math.abs((await tail.boundingBox())!.width - rest)).toBeLessThan(1);
  await page.evaluate(() => scrollBy({ top: -innerHeight * .5, behavior: "instant" }));
  await expect(comet).toHaveAttribute("data-direction", "backward");
  await expect(comet).toHaveAttribute("data-moving", "false");
  const head = (await comet.boundingBox())!;
  if (!isMobile) {
    await page.getByRole("button", { name: "Show Projects island" }).hover();
    expect((await comet.boundingBox())!.x).toBeCloseTo(head.x, 1);
  }
  await page.keyboard.press("Tab");
  await page.getByRole("button", { name: "Show Projects island" }).focus();
  expect(await page.getByRole("button", { name: "Show Projects island" }).evaluate(button => getComputedStyle(button).outlineStyle)).toBe("solid");
  expect((await comet.boundingBox())!.x).toBeCloseTo(head.x, 1);
  await page.emulateMedia({ reducedMotion: "reduce" });
  // WebKit retains a hidden SVG child's last bounds; check the wake's display
  // state directly instead of treating those stale bounds as visible pixels.
  await expect(page.locator("[data-comet-light] > g")).toHaveCSS("display", "none");
  await page.getByRole("button", { name: "Show Work island" }).click();
  await expectScene(page, "work");
  await expect(comet).toHaveAttribute("data-moving", "false");
});

test("one wheel burst lands on one island and a new gesture can reverse mid-flight", async ({ page, isMobile }) => {
  test.skip(isMobile, "Desktop wheel and trackpad input.");
  await page.goto("/#work");
  await expectScene(page, "work");
  const stage = page.locator("[data-island-stage]");
  const initialY = await page.evaluate(() => scrollY);
  await page.mouse.wheel(180, 105);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect(await page.evaluate(() => scrollY)).toBe(initialY);
  await expect(stage).not.toHaveAttribute("data-navigating");

  // Enough native scroll distance to skip Writing, followed by trackpad inertia.
  for (const delta of [1200, 220, 140, 85, 50, 25, 10, 5, 2]) await page.mouse.wheel(0, delta);
  await expect(page).toHaveURL(/#writing$/);
  await expect(stage).not.toHaveAttribute("data-navigating");
  await expectScene(page, "writing");
  await expect(page.locator("#writing [data-scene-copy]")).toHaveCSS("opacity", "1");

  // Small deltas add up. A reversal takes over immediately, even before
  // the camera has changed the active heading.
  const writingY = await page.evaluate(() => scrollY);
  await page.evaluate(() => {
    for (const deltaY of [8, 8, 8, 8]) {
      window.dispatchEvent(new WheelEvent("wheel", { deltaY, cancelable: true }));
    }
  });
  await expect(stage).toHaveAttribute("data-navigating", "true");
  await page.waitForFunction(y => scrollY > y + 10, writingY);
  await page.mouse.wheel(0, -120);
  await expect(stage).not.toHaveAttribute("data-navigating");
  await expectScene(page, "writing");
  await page.mouse.wheel(0, -1200);
  await expect(page).toHaveURL(/#work$/);
});

test("the route skips directly to a world and works in both directions from the keyboard", async ({ page, isMobile }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Island scenes" });
  const projects = nav.getByRole("button", { name: "Show Projects island" });
  if (isMobile) await projects.tap();
  else await projects.click();
  await expect(page).toHaveURL(/#projects$/);
  await expectScene(page, "projects");
  await projects.press("ArrowRight");
  await expect(nav.getByRole("button", { name: "Say hi" })).toBeFocused();
  await expect(page).toHaveURL(/#hello$/);
  await page.keyboard.press("ArrowLeft");
  await expect(projects).toBeFocused();
  await expect(page).toHaveURL(/#projects$/);
  await nav.getByRole("button", { name: "Home" }).click();
  await expect(page).toHaveURL(/:\d+\/$/);
  await expectScene(page, "intro");
});
