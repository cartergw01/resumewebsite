import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const sections = JSON.parse(readFileSync(new URL("../../content/best-reads.json", import.meta.url), "utf8")) as {
  topic: string;
  picks: { year: number; title: string; href: string }[];
}[];
// Stories under each year on the open sheet; the rest are rolled up.
const SHOWN = 2;
// A section's stories after the lead, counted by year, newest first.
const yearsOf = (picks: { year: number }[]) => {
  const counts = new Map<number, number>();
  for (const pick of picks.slice(1)) counts.set(pick.year, (counts.get(pick.year) ?? 0) + 1);
  return [...counts].sort(([a], [b]) => b - a);
};
const showing = (picks: { year: number }[]) => 1 + yearsOf(picks).reduce((sum, [, count]) => sum + Math.min(count, SHOWN), 0);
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

test("every year's round-up shows in every section, under its own heading", async ({ page }) => {
  await page.goto("/writing");
  const paper = newspaper(page);
  for (const { topic, picks } of sections) {
    await paper.getByRole("button", { name: topic, exact: true }).click();
    const article = paper.getByRole("article", { name: topic });
    // Year headings, newest first, one for each year with stories after the lead.
    await expect(article.getByRole("heading", { level: 3 }).filter({ hasText: /^\d{4}$/ })).toHaveText(yearsOf(picks).map(([year]) => String(year)));
    // The lead plus up to two stories from each year, each linking out in a new tab.
    const links = article.getByRole("link");
    await expect(links).toHaveCount(showing(picks));
    await expect(links.nth(1)).toHaveAttribute("target", "_blank");
  }
});

test("a long section's other stories are rolled up until the roll is pressed, each under its own year", async ({ page }) => {
  await page.goto("/writing");
  const paper = newspaper(page);
  const { topic, picks } = sections.reduce((longest, section) => section.picks.length > longest.picks.length ? section : longest);
  await paper.getByRole("button", { name: topic, exact: true }).click();
  const article = paper.getByRole("article", { name: topic });
  const links = article.getByRole("link");
  const years = article.getByRole("heading", { level: 3 }).filter({ hasText: /^\d{4}$/ });
  await expect(links).toHaveCount(showing(picks));

  // Pressing the roll unrolls the rest, each year's stories under that year:
  // no year's heading shows twice. The roll stays where it was on screen.
  const unroll = paper.getByRole("button", { name: `Unroll the rest of ${topic}` });
  await unroll.scrollIntoViewIfNeeded();
  const closedAt = (await unroll.boundingBox())!.y;
  await unroll.click();
  const rollUp = paper.getByRole("button", { name: `Roll up the rest of ${topic}` });
  await expect(rollUp).toHaveAttribute("aria-expanded", "true");
  await expect(links).toHaveCount(picks.length);
  await expect(years).toHaveText(yearsOf(picks).map(([year]) => String(year)));
  await page.waitForTimeout(700);
  expect(Math.abs((await rollUp.boundingBox())!.y - closedAt)).toBeLessThan(4);

  // Rolling it back up keeps the roll where it was on screen too.
  const before = (await rollUp.boundingBox())!.y;
  await rollUp.click();
  const roll = paper.getByRole("button", { name: `Unroll the rest of ${topic}` });
  await expect(roll).toHaveAttribute("aria-expanded", "false");
  await expect(links).toHaveCount(showing(picks));
  await page.waitForTimeout(700);
  expect(Math.abs((await roll.boundingBox())!.y - before)).toBeLessThan(4);
});

test("pulling the roll down unrolls it; a short tug doesn't", async ({ page, isMobile }) => {
  test.skip(isMobile, "Touch pulls are checked on the iOS Simulator; this drives a mouse.");
  await page.goto("/writing");
  const paper = newspaper(page);
  const { topic, picks } = sections.find(section => section.topic === "General")!;
  await paper.getByRole("button", { name: topic, exact: true }).click();
  const links = paper.getByRole("article", { name: topic }).getByRole("link");
  const roll = paper.getByRole("button", { name: `Unroll the rest of ${topic}` });
  await roll.scrollIntoViewIfNeeded();
  const pull = async (by: number) => {
    const box = (await roll.boundingBox())!;
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let step = 1; step <= 6; step++) await page.mouse.move(x, y + by * step / 6);
    await page.mouse.up();
  };
  // A tug short of the mark springs back, and isn't taken for a tap.
  await pull(12);
  await page.waitForTimeout(300);
  await expect(roll).toHaveAttribute("aria-expanded", "false");
  await expect(links).toHaveCount(showing(picks));
  // A real pull unrolls it.
  await pull(80);
  await expect(paper.getByRole("button", { name: `Roll up the rest of ${topic}` })).toHaveAttribute("aria-expanded", "true");
  await expect(links).toHaveCount(picks.length);
});

test("the roll unrolls from the keyboard too", async ({ page }) => {
  await page.goto("/writing");
  const paper = newspaper(page);
  const { topic, picks } = sections.find(section => section.topic === "General")!;
  await paper.getByRole("button", { name: topic, exact: true }).click();
  await paper.getByRole("button", { name: `Unroll the rest of ${topic}` }).focus();
  await page.keyboard.press("Enter");
  await expect(paper.getByRole("article", { name: topic }).getByRole("link")).toHaveCount(picks.length);
});

test("the list view no longer repeats the reading lists", async ({ page }) => {
  await page.goto("/writing");
  await page.getByRole("button", { name: "Read as a list" }).click();
  await expect(page.getByRole("region", { name: "Substack essay archive" })).not.toContainText("Best Things I Read");
});
