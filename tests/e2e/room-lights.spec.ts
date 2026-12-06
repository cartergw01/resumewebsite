import { expect, test } from "@playwright/test";

test("all three island controls align and stay clear of art and navigation", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Touch behavior is covered by the switch tests below.");
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/#work");
  for (const viewport of [
    { width: 1440, height: 900 }, { width: 1280, height: 720 },
    { width: 1024, height: 768 }, { width: 768, height: 1024 },
    { width: 390, height: 844 }, { width: 320, height: 568 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(viewport);
    let firstPosition: { x: number; y: number } | undefined;
    for (const world of ["work", "writing", "projects"]) {
      await page.getByRole("button", { name: `Show ${world} island`, exact: false }).click();
      await expect(page.locator("main[data-scene]")).toHaveAttribute("data-scene", world);
      const scene = page.locator(`#${world}`);
      const control = scene.getByRole("switch");
      await expect(control).toBeInViewport({ ratio: 1 });
      const button = (await control.boundingBox())!;
      const art = (await scene.locator("[data-scene-art]").boundingBox())!;
      const navigation = (await page.locator("[data-scene-nav]").boundingBox())!;
      expect(button.height).toBeGreaterThanOrEqual(44);
      // A pull chain centered under the island: its cord starts just inside
      // the rock, 79% of the rendered 3:2 frame's half-height below center.
      const halfFrame = Math.min(art.height, art.width * 2 / 3) / 2;
      expect(Math.abs(button.y - (art.y + art.height / 2 + halfFrame * 0.79))).toBeLessThan(2);
      const center = { x: button.x + button.width / 2, y: button.y };
      expect(center.x).toBeCloseTo(art.x + art.width / 2, 0);
      expect(button.y + button.height).toBeLessThanOrEqual(navigation.y);
      if (firstPosition) {
        expect(center.x).toBeCloseTo(firstPosition.x, 1);
        expect(center.y).toBeCloseTo(firstPosition.y, 1);
      } else firstPosition = center;
      // Verify the entire control receives clicks, rather than an invisible
      // navigation layer or the artwork behind it.
      expect(await control.evaluate(node => {
        const box = node.getBoundingClientRect();
        return [8, box.width / 2, box.width - 8].every(x =>
          node.contains(document.elementFromPoint(box.x + x, box.y + box.height / 2)));
      })).toBe(true);
      // Lit by default: the bead carries its glow.
      await expect(control.locator("[data-bead]")).not.toHaveCSS("box-shadow", "none");
    }
  }
});

for (const [world, room] of [["writing", "study"], ["projects", "workshop"]] as const) {
  test(`the ${room} light switch turns its lights off and on, and is remembered`, async ({ page, isMobile }) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`/#${world}`);
    await expect(page.locator("main[data-scene]")).toHaveAttribute("data-scene", world);
    const html = page.locator("html");
    const lightsSwitch = page.getByRole("switch", { name: `${room} lights` });
    await expect(lightsSwitch).toHaveAttribute("aria-checked", "true");
    await expect(lightsSwitch.locator('[data-say="pull"]')).toHaveText("pull");
    // The island's transform can round an edge by a fraction of a pixel in WebKit.
    await expect(lightsSwitch).toBeInViewport({ ratio: 0.999 });
    expect((await lightsSwitch.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    if (isMobile) await lightsSwitch.click();
    else { await lightsSwitch.focus(); await page.keyboard.press("Space"); }
    // The lights-off still is fetched on intent and crossfades in.
    await expect(html).toHaveAttribute(`data-${world}-lights`, "off");
    await expect(page.locator(`img[data-lights-off="${world}"]`)).toHaveCount(1);
    const onSwitch = page.getByRole("switch", { name: `${room} lights` });
    await expect(onSwitch).toHaveAttribute("aria-checked", "false");
    // Each room has its own switch: the other room stays lit.
    const other = world === "writing" ? "projects" : "writing";
    await expect(html).not.toHaveAttribute(`data-${other}-lights`, "off");
    // Remembered between visits.
    await page.reload();
    await expect(html).toHaveAttribute(`data-${world}-lights`, "off");
    await expect(page.getByRole("switch", { name: `${room} lights` })).toBeVisible();
    await page.getByRole("switch", { name: `${room} lights` }).click();
    await expect(html).not.toHaveAttribute(`data-${world}-lights`, "off");
    expect(errors).toEqual([]);
  });
}

for (const [world, room] of [["writing", "study"], ["projects", "workshop"]] as const) {
  test(`settling on the ${room} readies its staged switch, on phones too`, async ({ page, isMobile }) => {
    await page.goto(`/#${world}`);
    const visual = page.locator(`#${world} [data-island-visual]`);
    // The lights-off still and the light masks load once the room is settled.
    await expect(visual).toHaveAttribute("data-lights-gl", "ready", { timeout: 30_000 });
    // With a mouse the canvas draws the parallax; on phones the images stay
    // until the switch plays, so the settled island never swaps under the eye.
    if (isMobile) {
      await page.waitForTimeout(500);
      await expect(visual).not.toHaveAttribute("data-parallax");
    } else await expect(visual).toHaveAttribute("data-parallax", "on");
    await expect(page.locator(`img[data-lights-off="${world}"]`)).toHaveCount(1);
    await page.getByRole("switch", { name: `${room} lights` }).click();
    await expect(page.locator("html")).toHaveAttribute(`data-${world}-lights`, "off");
    // On phones the canvas plays the switch, then hands back to the images.
    if (isMobile) await expect(visual).not.toHaveAttribute("data-parallax", { timeout: 5_000 });
    // The switch didn't wait: everything it needed was already there.
    await expect(page.getByRole("switch", { name: `${room} lights` })).not.toHaveAttribute("aria-busy", "true");
  });
}

test("pulling the study's chain down toggles its lights and stays on the island", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Touch pulls share these handlers; the swipe exclusion is checked by hand.");
  await page.goto("/#writing");
  await expect(page.locator("main[data-scene]")).toHaveAttribute("data-scene", "writing");
  const chain = page.getByRole("switch", { name: "study lights" });
  await expect(chain).toBeVisible();
  const box = (await chain.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  // A short drag springs back without toggling.
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 8, { steps: 4 });
  await page.mouse.up();
  await expect(chain).toHaveAttribute("aria-checked", "true");
  // A full pull says what it will do, then turns the lights off.
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 30, { steps: 6 });
  await expect(chain.locator('[data-say="action"]')).toHaveCSS("opacity", "1");
  await expect(chain.locator('[data-say="action"]')).toHaveText("lights off");
  await page.mouse.up();
  await expect(page.locator("html")).toHaveAttribute("data-writing-lights", "off");
  await expect(chain).toHaveAttribute("aria-checked", "false");
  await expect(page.locator("main[data-scene]")).toHaveAttribute("data-scene", "writing");
});
