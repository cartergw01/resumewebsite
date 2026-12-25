// Save how each essay begins, from the flying Arrows feed, for the essay
// board's reading sheet. Run after publishing; the result is committed, so the site never
// fetches anything at build time.
// node scripts/essay-openings.mjs  ->  content/essay-openings.json
import { publishManifest } from "./asset-files.mjs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readEssayContent } from "./essay-content.mjs";

const decode = (text) => text
  .replace(/<br\s*\/?>/g, " ")
  .replace(/<[^>]+>/g, "")
  .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
  .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
  // &amp; last, so an escaped entity like &amp;lt; stays the text "&lt;".
  .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&")
  .replace(/\s+/g, " ")
  .trim();

// The first real paragraphs, up to about a short page: whole sentences only.
function opening(html) {
  // Images and their captions, headings and footnote markers aren't the essay.
  html = html
    .replace(/<figure[\s\S]*?<\/figure>/g, "")
    .replace(/<figcaption[\s\S]*?<\/figcaption>/g, "")
    .replace(/<h[1-6][\s\S]*?<\/h[1-6]>/g, "")
    .replace(/<a[^>]*class="footnote-anchor[^"]*"[^>]*>[\s\S]*?<\/a>/g, "")
    .replace(/<sup[\s\S]*?<\/sup>/g, "")
    .replace(/<blockquote[\s\S]*?<\/blockquote>/g, "");
  const paragraphs = [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)]
    .map(([, inner]) => decode(inner))
    .filter((text) => text.length > 40 && !/^(subscribe|share|thanks for reading)/i.test(text));
  const kept = [];
  let length = 0;
  for (const paragraph of paragraphs) {
    if (length > 0 && length + paragraph.length > 420) break;
    kept.push(paragraph);
    length += paragraph.length;
    if (length > 220) break;
  }
  let text = kept.join("\n\n");
  if (text.length > 460) {
    const cut = text.slice(0, 460);
    const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
    text = end > 120 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
  }
  return text;
}

// The feed only carries the latest posts, so keep what's saved for older
// essays and only refresh the ones with a usable opening.
export async function refreshOpenings(saved, essays, feed) {
  const openings = JSON.parse(await readFile(saved, "utf8").catch((error) => {
    if (error.code === "ENOENT") return "{}";
    throw error;
  }));
  const items = [...feed.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, item]) => ({
    slug: item.match(/<link>https:\/\/carterko\.substack\.com\/p\/([^<]+)<\/link>/)?.[1],
    html: item.match(/<content:encoded><!\[CDATA\[([\s\S]*?)\]\]><\/content:encoded>/)?.[1] ?? "",
  }));
  for (const { slug } of essays) {
    const item = items.find((entry) => entry.slug === slug);
    if (!item) {
      if (!openings[slug]) console.warn(`Not in the feed: ${slug}`);
      continue;
    }
    const text = opening(item.html);
    if (text) openings[slug] = text;
    else console.warn(`No opening in the feed for ${slug}, skipping.`);
  }
  return openings;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const response = await fetch("https://carterko.substack.com/feed");
  if (!response.ok) throw new Error(`The feed answered ${response.status}`);
  // Reading lists open on other writers' words, so they keep just their own subtitle.
  const { essays } = await readEssayContent();
  const saved = path.resolve(import.meta.dirname, "../content/essay-openings.json");
  const openings = await refreshOpenings(saved, essays, await response.text());
  await publishManifest(saved, openings);
  console.log(`Saved the openings of ${Object.keys(openings).length} essays.`);
}
