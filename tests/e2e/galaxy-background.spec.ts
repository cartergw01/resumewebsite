import { expect, test } from "@playwright/test";
import { expectRocketLaunched, watchRocketLaunch } from "./rocket-launch";

test("background video advances without scrolling, keeps playing across islands, and loops", async ({ page }) => {
  await page.goto("/");
  const video = page.locator("[data-background-video]");
  const visual = page.locator("[data-background-visual]");
  await expect(visual).toHaveAttribute("data-video-ready", "true");
  await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.currentTime)).toBeGreaterThan(0.1);
  // Muted, looping and inline. It has no autoplay attribute: the code starts
  // it once, outside any gesture, so in-app browsers that refuse inline
  // autoplay keep the poster instead of opening a fullscreen player (1ab6317).
  expect(await video.evaluate((node: HTMLVideoElement) => node.muted && node.loop && node.playsInline && node.hasAttribute("webkit-playsinline") && !node.autoplay)).toBe(true);
  expect(await video.evaluate((node: HTMLVideoElement) => node.duration)).toBeCloseTo(12, 1);
  const viewport = page.viewportSize()!;
  expect(await video.evaluate((node: HTMLVideoElement) => node.currentSrc)).toContain(`starfield-loop-${viewport.width <= viewport.height ? "mobile" : "desktop"}-v1.mp4`);

  // Decode two actual video frames: advancing time alone could conceal a still clip.
  const frame = () => video.evaluate((node: HTMLVideoElement) => {
    const canvas = document.createElement("canvas");
    canvas.width = 320; canvas.height = 180;
    canvas.getContext("2d")!.drawImage(node, 0, 0, 320, 180);
    return canvas.toDataURL();
  });
  const initialFrame = await frame();
  await expect.poll(frame).not.toBe(initialFrame);
  expect(await page.evaluate(() => scrollY)).toBe(0);

  // There is no manual pause control; the video keeps playing across islands.
  await expect(page.getByRole("button", { name: /background video/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Show Work island" }).click();
  await page.getByRole("button", { name: "Show Writing island" }).click();
  await expect(page.locator("main[data-scene]")).toHaveAttribute("data-scene", "writing");
  await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.paused)).toBe(false);
  await page.getByRole("button", { name: "Show Projects island" }).click();
  await expect(page.locator("main[data-scene]")).toHaveAttribute("data-scene", "projects");
  await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.paused)).toBe(false);
  await video.evaluate((node: HTMLVideoElement) => { node.currentTime = 11.75; });
  await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.currentTime)).toBeLessThan(2);
  await expect(visual).toHaveAttribute("data-video-ready", "true");
  await page.getByRole("link", { name: /^Projects,/ }).focus();
  await watchRocketLaunch(page);
  await page.keyboard.press("Enter");
  await expectRocketLaunched(page);
  await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.paused)).toBe(true);
  await expect(page).toHaveURL(/\/projects$/, { timeout: 15_000 });
});

test("reduced motion uses a poster and follows preference changes", async ({ page }) => {
  const requested: string[] = [];
  page.on("request", (request) => { if (/starfield-loop-.*\.mp4/.test(request.url())) requested.push(request.url()); });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const visual = page.locator("[data-background-visual]");
  const video = page.locator("[data-background-video]");
  await expect(visual).toHaveAttribute("data-video-ready", "false");
  await expect.poll(() => visual.locator("img").evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true);
  expect(requested).toEqual([]);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(visual).toHaveAttribute("data-video-ready", "true");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(visual).toHaveAttribute("data-video-ready", "false");
  await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.paused)).toBe(true);
});

test("background video switches orientation and continues playing", async ({ page }) => {
  await page.goto("/");
  const video = page.locator("[data-background-video]");
  for (const [width, height, variant] of [[390, 844, "mobile"], [844, 390, "desktop"]] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.currentSrc)).toContain(`starfield-loop-${variant}-v1.mp4`);
    await expect(page.locator("[data-background-visual]")).toHaveAttribute("data-video-ready", "true");
    await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.currentTime)).toBeGreaterThan(0.1);
    const bounds = await video.boundingBox();
    expect(bounds!.width).toBeGreaterThanOrEqual(width);
    expect(bounds!.height).toBeGreaterThanOrEqual(height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test("failed background video retains its poster and working island entry", async ({ page }) => {
  await page.route("**/starfield-loop-*-v1.mp4", (route) => route.abort());
  await page.goto("/#work");
  const visual = page.locator("[data-background-visual]");
  await expect(visual).toHaveAttribute("data-video-ready", "false");
  await expect.poll(() => visual.locator("img").evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true);
  await expect(visual.locator("picture")).toHaveCSS("opacity", "1");
  await expect(page.getByRole("heading", { name: "Work", exact: true })).toBeVisible();
  await watchRocketLaunch(page);
  await page.getByRole("link", { name: /^Work,/ }).click();
  await expectRocketLaunched(page);
  await expect(page).toHaveURL(/\/work$/, { timeout: 15_000 });
});
