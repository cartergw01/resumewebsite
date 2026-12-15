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
