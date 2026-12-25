import { expect, test } from "@playwright/test";
import objects from "../../lib/workshop-objects.json" with { type: "json" };

test("all three island controls align and stay clear of art and navigation", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Touch behavior is covered by the switch tests below.");
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/#work");
  for (const viewport of [
    { width: 1440, height: 900 }, { width: 1280, height: 720 },
    { width: 1024, height: 768 }, { width: 768, height: 1024 },
    { width: 390, height: 844 }, { width: 320, height: 568 },
    { width: 844, height: 390 }, { width: 2600, height: 1930 },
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
      // The hit areas line up even though the rock edges have different heights.
      const frameHeight = Math.min(art.height, art.width * 2 / 3);
      const top = art.y + (art.height - frameHeight) / 2;
      const bead = (await control.locator("[data-bead]").boundingBox())!;
      expect(button.y).toBeGreaterThanOrEqual(top + frameHeight * 0.895 - 1);
      expect(bead.y).toBeGreaterThan(top + frameHeight * 0.93);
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

test("each cord stays inside the rock through the float, with the beads aligned", async ({ page }) => {
  await page.goto("/");
  let firstBeads: number[] | undefined;
  for (const world of ["work", "writing", "projects"]) {
    await page.getByRole("button", { name: `Show ${world} island` }).click();
    const scene = page.locator(`#${world}`);
    await expect(scene.getByRole("switch")).toBeVisible();
    await expect(page.locator("[data-island-stage]")).toHaveAttribute("data-travelling", "false");
    const samples = await scene.evaluate(async node => {
      const visual = node.querySelector<HTMLElement>("[data-island-visual]")!;
      const image = visual.querySelector<HTMLImageElement>("img")!;
      await image.decode();
      const path = node.querySelector<SVGPathElement>("[data-cord]")!;
      const bead = node.querySelector<HTMLElement>("[data-bead]")!;
      // Sample the actual silhouette so a re-render with a different crop
      // can't quietly move the rock away from the chain again.
      const canvas = document.createElement("canvas");
      canvas.width = 600;
      canvas.height = 400;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const animations = node.getAnimations({ subtree: true });
      return [0, 3500].map(time => {
        for (const animation of animations) {
          if (!(animation instanceof CSSAnimation)) continue;
          if (/tap-hint|chain-sway|island-float/.test(animation.animationName)) {
            animation.pause();
            animation.currentTime = animation.animationName.includes("island-float") ? time : 0;
          }
        }
        const box = image.getBoundingClientRect();
        const scale = Math.min(box.width / canvas.width, box.height / canvas.height);
        const start = path.getPointAtLength(0).matrixTransform(path.getScreenCTM()!);
        const x = (start.x - box.x - box.width / 2) / scale + canvas.width / 2;
        const y = (start.y - box.y - box.height / 2) / scale + canvas.height / 2;
        return { x, y, alpha: ctx.getImageData(x, y, 1, 1).data[3], bead: bead.getBoundingClientRect().y };
      });
    });
    for (const sample of samples) {
      expect(sample.alpha, world).toBeGreaterThan(200);
      expect(sample.x).toBeCloseTo(300, 0);
    }
    expect(samples[0].y).toBeCloseTo(samples[1].y, 1);
    expect(samples[0].bead - samples[1].bead).toBeCloseTo(7, 1);
    firstBeads ??= samples.map(sample => sample.bead);
    for (const [i, sample] of samples.entries()) expect(sample.bead).toBeCloseTo(firstBeads[i], 0);
  }
});

test("the workshop switch powers down the Taipei Run screen", async ({ page }) => {
  await page.goto("/#projects");
  // The WebGL switch and the still fallback both use these two renders.
  // Sample inside the screen at the cabinet's projected interaction point.
  const screenBrightness = (state: "on" | "off") =>
    page.locator(`#projects img[data-lights-${state}]`).evaluate(async (element, [x, y]) => {
      const image = element as HTMLImageElement;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(image, .5 - x, .5 - y, 1200, 800);
      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
      return (r + g + b) / 3;
    }, objects["taipei-run"].point);
  expect(await screenBrightness("on")).toBeGreaterThan(80);
  await page.getByRole("switch", { name: "workshop lights" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-projects-lights", "off");
  expect(await screenBrightness("off")).toBeLessThan(30);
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
    const lightSwitch = page.getByRole("switch", { name: `${room} lights` });
    // Measure from the actual click, excluding Playwright's actionability wait.
    const lamp = visual.locator(`[data-room-light="${world}"]`).first();
    await expect(lamp).not.toHaveCSS("opacity", "0");
    await lightSwitch.evaluate((button, world) => {
      button.addEventListener("click", () => {
        const start = performance.now();
        const lamp = document.querySelector(`[data-room-light="${world}"]`)!;
        const check = () => {
          if (getComputedStyle(lamp).opacity === "0") performance.measure("switch-off", { start });
          else if (performance.now() - start < 2500) requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      }, { capture: true, once: true });
    }, world);
    await lightSwitch.click();
    await expect(page.locator("html")).toHaveAttribute(`data-${world}-lights`, "off");
    // A staged switch should respond well before the 2.5 s decode timeout.
    await expect(lamp).toHaveCSS("opacity", "0");
    await expect.poll(() => page.evaluate(() => performance.getEntriesByName("switch-off", "measure")[0]?.duration)).toBeLessThan(1000);
    // On phones the canvas plays the switch, then hands back to the images.
    if (isMobile) await expect(visual).not.toHaveAttribute("data-parallax", { timeout: 5_000 });
    await expect(lightSwitch).not.toHaveAttribute("aria-busy", "true");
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
