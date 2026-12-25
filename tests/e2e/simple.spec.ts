import { expect, test } from "@playwright/test";
import { hydrated } from "./hydrated";

test("essay previews fit at the top right and follow the pointer again after resting", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Previews require a mouse.");
  await page.setViewportSize({ width: 830, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/simple");
  await hydrated(page);
  const row = page.getByRole("region", { name: "Writing" }).locator("li a").first();
  await row.evaluate(node => node.scrollIntoView({ block: "start", behavior: "instant" }));
  const bounds = (await row.boundingBox())!;
  const right = Math.floor(bounds.x + bounds.width - 5);
  const left = Math.ceil(bounds.x + 5);
  const y = Math.floor(bounds.y + bounds.height / 2);
  const preview = page.locator('[data-shape="page"]');
  await page.mouse.move(right, y);
  await expect(preview).toHaveCSS("opacity", "1");
  await expect.poll(() => preview.boundingBox()).toMatchObject({ x: right - 24 - 240, y: 16, width: 240, height: 300 });
  await page.mouse.move(left, y);
  await expect.poll(() => preview.boundingBox()).toMatchObject({ x: left + 24, y: 16 });
  const writes = await preview.evaluate(async node => {
    let count = 0;
    const observer = new MutationObserver(records => { count += records.length; });
    observer.observe(node, { attributes: true, attributeFilter: ["style"] });
    for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame);
    observer.disconnect();
    return count;
  });
  expect(writes).toBe(0);
  await page.mouse.move(right, y);
  await expect.poll(() => preview.boundingBox()).toMatchObject({ x: right - 24 - 240, y: 16 });
});

test("the simple page remembers light mode and advances to the next thought", async ({ page }) => {
  await page.goto("/simple");
  await hydrated(page);

  const light = page.getByRole("button", { name: "Light mode", exact: true });
  const dark = page.getByRole("button", { name: "Dark mode", exact: true });
  const body = page.locator("body");
  const original = await body.evaluate((node) => getComputedStyle(node).backgroundColor);
  await expect(light).toHaveText("");
  await expect(light.locator("svg")).toBeVisible();
  await light.click();
  await expect(dark).toHaveText("");
  await expect(dark.locator("svg")).toBeVisible();
  await expect(body).not.toHaveCSS("background-color", original);
  await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute("content", "light");

  await page.reload();
  await expect(dark).toBeVisible();
  await expect(body).not.toHaveCSS("background-color", original);

  const thoughts = page.getByRole("region", { name: "Thoughts" });
  const post = thoughts.getByRole("link");
  const first = await post.innerText();
  await thoughts.getByRole("button", { name: "next thought", exact: true }).click();
  await expect(post).not.toHaveText(first);
  await expect(post).toBeVisible();

  await dark.click();
  await expect(light).toBeVisible();
  await expect(body).toHaveCSS("background-color", original);
});

test("the island light travels to the name and back without leaving an overlay", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/#projects");
  await hydrated(page);
  await expect(page.locator("main[data-scene]")).toHaveAttribute("data-scene", "projects");
  await expect.poll(() => page.locator("#projects [data-island-visual] > img").first()
    .evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);

  const simple = page.getByRole("link", { name: "Simple version" });
  const light = page.locator("[data-carried-light]");
  await simple.click();
  await expect(page.locator('canvas[data-warp="collapse"]')).toBeVisible();
  await expect(light).toHaveAttribute("data-flying", "to-name");
  await expect(page.locator("[data-stop]")).toHaveAttribute("data-landed", "");
  await expect(light).toHaveCount(0);
  await page.getByRole("button", { name: "Light mode" }).click();
  await page.getByRole("link", { name: "Islands", exact: true }).click();
  await expect(light).toHaveAttribute("data-flying", "to-world");
  await expect(page.locator('canvas[data-warp="expand"]')).toBeVisible();
  await expect(page.locator("[data-warp], [data-carried-light]")).toHaveCount(0);
  await expect(page.locator("[data-island-stage]")).toHaveCSS("opacity", "1");
  await expect(page.locator("html")).not.toHaveAttribute("data-arrival");
  await expect(page.locator("html")).not.toHaveAttribute("data-return-timer");
  await expect(simple).toBeVisible();
  expect(errors).toEqual([]);
});

test("a stalled return restores the simple page and its full stop", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "One stalled navigation covers the shared timeout.");
  await page.clock.install();
  await page.route(url => url.pathname === "/", () => { /* keep the homepage request pending */ });
  await page.goto("/simple");
  await hydrated(page);
  const root = page.locator("html");
  const simple = page.locator("[data-simple-page]");
  await page.getByRole("link", { name: "Islands", exact: true }).click();
  await expect(root).toHaveAttribute("data-arrival", "unwarp");
  await expect(simple).toHaveCSS("opacity", "0");
  await page.clock.fastForward(8100);
  await expect(simple).toHaveCSS("opacity", "1");
  await expect(page.locator("[data-stop]")).toHaveCSS("opacity", "1");
  await expect(page.locator("[data-carried-light]")).toHaveCount(0);
  await expect(root).not.toHaveAttribute("data-arrival");
  await expect(root).not.toHaveAttribute("data-flight-start");
});

test("reduced motion skips both island transitions", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await hydrated(page);
  await page.getByRole("link", { name: "Simple version" }).click();
  await expect(page.locator("[data-simple-page]")).toBeVisible();
  await expect(page.locator("[data-warp], [data-carried-light]")).toHaveCount(0);
  await page.getByRole("link", { name: "Islands", exact: true }).click();
  await expect(page.locator("[data-island-stage]")).toBeVisible();
  await expect(page.locator("[data-warp], [data-carried-light]")).toHaveCount(0);
});
