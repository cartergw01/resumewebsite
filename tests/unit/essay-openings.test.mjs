import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { readEssayContent } from "../../scripts/essay-content.mjs";
import { refreshOpenings } from "../../scripts/essay-openings.mjs";

const openings = JSON.parse(readFileSync(new URL("../../content/essay-openings.json", import.meta.url), "utf8"));

async function fixture(t) {
  const dir = await mkdtemp(path.join(tmpdir(), "essay-openings-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return path.join(dir, "openings.json");
}

test("only a missing file counts as empty history", async t => {
  const saved = await fixture(t);
  assert.deepEqual(await refreshOpenings(saved, [], ""), {});
  await assert.rejects(refreshOpenings(path.dirname(saved), [], ""), { code: "EISDIR" });
  await writeFile(saved, "{");
  await assert.rejects(refreshOpenings(saved, [], ""), SyntaxError);
});

test("a partial feed refreshes only the entries with usable text", async t => {
  const saved = await fixture(t);
  const previous = { older: "outside the feed", missing: "keep me", empty: "keep me too", recent: "replace me" };
  await writeFile(saved, JSON.stringify(previous));
  const essays = Object.keys(previous).map(slug => ({ slug }));
  const text = "A complete paragraph long enough to qualify as an opening.";
  const item = (slug, html) => `<item><link>https://carterko.substack.com/p/${slug}</link>
    <content:encoded>${html}</content:encoded></item>`;
  const feed = item("missing", "") + item("empty", "<![CDATA[<p>Short</p>]]>") +
    item("recent", `<![CDATA[<p>${text}</p>]]>`);
  t.mock.method(console, "warn", () => {});
  assert.deepEqual(await refreshOpenings(saved, essays, feed), { ...previous, recent: text });
});

// The reading sheet shows how each essay begins: a new essay needs
// `node scripts/essay-openings.mjs` after it's published.
test("every essay on the board has its opening saved", async () => {
  const { essays } = await readEssayContent();
  for (const essay of essays) {
    assert.ok(openings[essay.slug]?.length > 40, `${essay.title} has no opening in content/essay-openings.json`);
  }
});
