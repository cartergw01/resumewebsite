import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const sections = JSON.parse(readFileSync(new URL("../../content/best-reads.json", import.meta.url), "utf8")) as {
  topic: string;
  picks: { year: number; title: string; href: string }[];
}[];
const newspaper = (page: Page) => page.getByRole("region", { name: "A collection of my favorite books, essays, and articles" });

test("the newspaper opens on its first section, with every section named in the bar", async ({ page }) => {
  await page.goto("/writing");
  const paper = newspaper(page);
  const bar = paper.getByRole("group", { name: "Sections" }).getByRole("button");
  await expect(bar).toHaveText(sections.map(({ topic }) => topic));
  await expect(bar.first()).toHaveAttribute("aria-pressed", "true");
  const [first] = sections;
  const article = paper.getByRole("article", { name: first.topic });
  await expect(article.getByRole("heading", { level: 3 }).first()).toHaveText(first.picks[0].title);
  await expect(article.getByRole("link").first()).toHaveAttribute("href", first.picks[0].href);
  // The other sections are in the page, just not showing.
  await expect(paper.getByRole("article")).toHaveCount(1);
});

const general = sections.find(section => section.topic === "General")!;
async function openGeneral(page: Page, room = false) {
  await page.goto("/writing");
  // The paper is last on the page, so the roll sits low on the screen. Room below lets a test drag it clear of the edge, where the page moves along too.
  if (room) await page.locator("main").evaluate(node => { node.style.paddingBottom = "100vh"; });
  const paper = newspaper(page);
  await paper.getByRole("button", { name: general.topic, exact: true }).click();
  const article = paper.getByRole("article", { name: general.topic });
  const roll = article.locator('button[class*="roll"]');
  const sheet = article.locator('[class*="BestReads_sheet__"]');
  await expect(roll).toHaveAttribute("aria-expanded", "false");
  // With the roll in the upper half of the screen there is room to drag it.
  const centre = () => roll.evaluate(node => { const box = node.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; });
  await roll.evaluate(node => window.scrollBy({ top: node.getBoundingClientRect().top - innerHeight * .35, behavior: "instant" }));
  const height = () => sheet.evaluate(node => node.getBoundingClientRect().height);
  // The roll shows once that it pulls; let it finish.
  await page.waitForTimeout(600);
  await expect(roll).not.toHaveAttribute("data-hint", "");
  return { article, roll, centre, height, links: article.getByRole("link") };
}

test("the roll lets out a little paper once, when it's first seen, and winds it back", async ({ page }) => {
  await page.goto("/writing");
  const roll = newspaper(page).getByRole("button", { name: "Unroll the rest of Books" });
  const height = () => newspaper(page).locator('[class*="BestReads_sheet__"]').first().evaluate(node => (node as HTMLElement).offsetHeight);
  const closed = await height();
  const show = () => roll.evaluate(node => window.scrollBy({ top: node.getBoundingClientRect().top - innerHeight * .5, behavior: "instant" }));
  await show();
  await expect.poll(height, { intervals: [50] }).toBeGreaterThan(closed + 20);
  await expect.poll(height).toBe(closed);
  await expect(roll).toHaveAttribute("aria-expanded", "false");
  // Only once.
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.waitForTimeout(200);
  await show();
  await page.waitForTimeout(900);
  expect(await height()).toBe(closed);
});

test("reduced motion leaves the roll still", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  // A hint can start on the first section or finish while openGeneral settles.
  await page.addInitScript(() => {
    const probe = window as Window & { rollHintSeen?: boolean };
    probe.rollHintSeen = false;
    new MutationObserver(records => {
      if (records.some(({ target }) => target instanceof HTMLButtonElement && target.matches('button[aria-label^="Unroll the rest of "]'))) {
        probe.rollHintSeen = true;
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-hint"] });
  });
  const { roll, height } = await openGeneral(page);
  await expect(roll).toBeInViewport({ ratio: .5 });
  const closed = await height();
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => (window as Window & { rollHintSeen?: boolean }).rollHintSeen)).toBe(false);
  expect(await height()).toBe(closed);
  await expect(roll).toHaveAttribute("aria-expanded", "false");
});

test("every section's name is on the paper, none cut off", async ({ page }) => {
  await page.goto("/writing");
  const paper = newspaper(page);
  const edge = (await paper.boundingBox())!;
  for (const { topic } of sections) {
    const name = (await paper.getByRole("button", { name: topic, exact: true }).boundingBox())!;
    expect(name.x).toBeGreaterThan(edge.x);
    expect(name.x + name.width).toBeLessThan(edge.x + edge.width);
  }
});

test("every section is one alphabetical list of equals, and its roll holds the rest", async ({ page }) => {
  await page.goto("/writing");
  const paper = newspaper(page);
  for (const { topic, picks } of sections) {
    await paper.getByRole("button", { name: topic, exact: true }).click();
    const article = paper.getByRole("article", { name: topic });
    const links = article.getByRole("link");
    // What is still rolled up can't be tabbed to or read out.
    await expect.poll(() => links.count()).toBeLessThan(picks.length);
    await article.getByRole("button", { name: `Unroll the rest of ${topic}` }).press("Enter");
    await expect(article.getByRole("button", { name: `Roll up the rest of ${topic}` })).toHaveAttribute("aria-expanded", "true");
    await expect(links).toHaveCount(picks.length);
    await expect(links.nth(1)).toHaveAttribute("target", "_blank");
    // The titles are the only headings, in the saved alphabetical order, all one size.
    const headings = article.getByRole("heading");
    await expect(headings).toHaveText(picks.map(({ title }) => title));
    expect(await headings.evaluateAll(nodes => new Set(nodes.map(node => getComputedStyle(node).fontSize)).size)).toBe(1);
    // Read across, then down.
    const places = await headings.evaluateAll(nodes => nodes.map(node => { const box = node.closest("li")!; return { x: box.offsetLeft, y: box.offsetTop }; }));
    for (let i = 1; i < places.length; i++) expect(places[i].y > places[i - 1].y || places[i].x > places[i - 1].x).toBe(true);
  }
});

test("a tap unrolls the paper down the page, and rolling it up keeps the roll in place", async ({ page, isMobile }) => {
  const { article, roll, centre, links } = await openGeneral(page);
  const press = () => isMobile ? roll.tap() : roll.click();
  const top = () => article.evaluate(node => node.getBoundingClientRect().top);
  const before = await top();
  await press();
  await expect(links).toHaveCount(general.picks.length);
  expect(Math.abs(await top() - before)).toBeLessThan(2);
  await roll.evaluate(node => window.scrollBy({ top: node.getBoundingClientRect().top - innerHeight * .5, behavior: "instant" }));
  const at = (await centre()).y;
  await press();
  await expect(roll).toHaveAttribute("aria-expanded", "false");
  await expect.poll(() => links.count()).toBeLessThan(general.picks.length);
  expect(Math.abs((await centre()).y - at)).toBeLessThan(4);
});

test("dragging the roll with a mouse brings the paper out under it, both ways", async ({ page, isMobile }) => {
  test.skip(isMobile, "The touch drag is covered separately.");
  const { roll, centre, height, links } = await openGeneral(page, true);
  const start = await centre(), closed = await height(), shown = await links.count();
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  // Every bit of the drag shows as much more paper, with the roll still under the mouse.
  for (const by of [40, 90, 150, 220]) {
    await page.mouse.move(start.x, start.y + by, { steps: 4 });
    await expect.poll(async () => Math.abs(await height() - closed - by)).toBeLessThan(2);
    expect(Math.abs((await centre()).y - start.y - by)).toBeLessThan(4);
  }
  await page.waitForTimeout(120);
  await page.mouse.up();
  // It stays where it was let go, and that wasn't a click.
  await page.waitForTimeout(300);
  expect(Math.abs(await height() - closed - 220)).toBeLessThan(2);
  await expect(roll).toHaveAttribute("aria-expanded", "false");
  expect(await links.count()).toBeGreaterThan(shown);
  // Back up winds it in.
  const now = await centre();
  await page.mouse.move(now.x, now.y);
  await page.mouse.down();
  await page.mouse.move(now.x, now.y - 100, { steps: 6 });
  await expect.poll(async () => Math.abs(await height() - closed - 120)).toBeLessThan(2);
  await page.waitForTimeout(120);
  await page.mouse.up();
});

test("holding the roll near the bottom of the screen keeps unrolling", async ({ page, isMobile }) => {
  test.skip(isMobile, "This drives a mouse.");
  const { centre, height } = await openGeneral(page);
  const start = await centre(), closed = await height(), bottom = page.viewportSize()!.height - 20;
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, bottom, { steps: 8 });
  await expect.poll(height, { timeout: 8000 }).toBeGreaterThan(closed + bottom - start.y + 300);
  expect(Math.abs((await centre()).y - bottom)).toBeLessThan(30);
  await page.mouse.up();
});

test("a finger drags the roll, and a quick swipe up over it still scrolls the page", async ({ page, context, browserName, isMobile }) => {
  test.skip(!isMobile || browserName !== "chromium", "Real touches need mobile Chromium.");
  const { centre, height, roll } = await openGeneral(page, true);
  const session = await context.newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) => session.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const drag = async (from: { x: number; y: number }, by: number, hold = 0) => {
    await send("touchStart", from.x, from.y);
    await page.waitForTimeout(hold);
    for (let step = 1; step <= 10; step++) { await send("touchMove", from.x, from.y + by * step / 10); await page.waitForTimeout(16); }
  };
  const closed = await height(), start = await centre(), scrolled = await page.evaluate(() => scrollY);
  await drag(start, 200);
  await expect.poll(async () => Math.abs(await height() - closed - 200)).toBeLessThan(2);
  expect(Math.abs((await centre()).y - start.y - 200)).toBeLessThan(4);
  expect(await page.evaluate(() => scrollY)).toBe(scrolled);
  await page.waitForTimeout(120);
  await send("touchEnd");
  await page.waitForTimeout(200);
  const out = await height();
  expect(Math.abs(out - closed - 200)).toBeLessThan(2);
  await expect(roll).toHaveAttribute("aria-expanded", "false");
  // Held first, dragging up winds it back in.
  await drag(await centre(), -80, 260);
  await expect.poll(async () => Math.abs(await height() - out + 80)).toBeLessThan(2);
  await page.waitForTimeout(120);
  await send("touchEnd");
  // A quick swipe up is the page's.
  const left = await height();
  await drag(await centre(), -150);
  await send("touchEnd");
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(scrolled + 60);
  expect(await height()).toBe(left);
});

test("at the foot of the page a finger can still pull the roll, and the page follows", async ({ page, context, browserName, isMobile }) => {
  test.skip(!isMobile || browserName !== "chromium", "Real touches need mobile Chromium.");
  const { centre, height } = await openGeneral(page);
  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
  const session = await context.newCDPSession(page);
  const start = await centre(), closed = await height(), end = start.y + 150;
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
  for (let step = 1; step <= 10; step++) { await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: start.x, y: start.y + 15 * step }] }); await page.waitForTimeout(16); }
  // Held there, more and more paper comes out with the roll still under the finger.
  await expect.poll(height).toBeGreaterThan(closed + 350);
  expect(Math.abs((await centre()).y - end)).toBeLessThan(30);
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
});

test("the subscribe box sits in the middle of the page, between the board and the favorite reads", async ({ page }) => {
  await page.goto("/writing");
  const top = (selector: string) => page.locator(selector).evaluate(node => node.getBoundingClientRect().top);
  expect(await top(".fa-card")).toBeGreaterThan(await top('[class*="WritingViews_frame"]'));
  expect(await top(".fa-card")).toBeLessThan(await top('[class*="BestReads_paper"]'));
  const [left, right] = await page.locator(".fa-card").evaluate(node => { const box = node.getBoundingClientRect(); return [box.left, document.documentElement.clientWidth - box.right]; });
  expect(Math.abs(left - right)).toBeLessThan(1.5);
});

test("the list view no longer repeats the reading lists", async ({ page }) => {
  await page.goto("/writing");
  await page.getByRole("button", { name: "Read as a list" }).click();
  await expect(page.getByRole("region", { name: "Substack essay archive" })).not.toContainText("Best Things I Read");
});
