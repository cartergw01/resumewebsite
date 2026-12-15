import { expect, test } from "@playwright/test";
import { hydrated } from "./hydrated";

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
  await expect(simple).toBeVisible();
  expect(errors).toEqual([]);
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
