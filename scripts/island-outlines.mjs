// Traces each island still's outline from its alpha channel and writes
// lib/island-outlines.json: one polygon per island in the 1200 × 800 render
// space. IslandLink clips its hover and click area to it, so the empty
// corners of the picture's rectangle don't count as the island.
// Run after re-rendering an island: node scripts/island-outlines.mjs
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const WIDTH = 1200, HEIGHT = 800;
const BAND = 8;      // rows per step of the outline
const PAD = 6;       // a little slack past the artwork's edge
const OPAQUE = 40;   // alpha (0–255) that counts as island

const renders = JSON.parse(await readFile(new URL("../lib/blender-islands.json", import.meta.url), "utf8"));
const [flag, world] = process.argv.slice(2);
if (flag && (flag !== "--world" || !Object.hasOwn(renders, world))) throw new Error("Use --world work, writing, or projects");
const output = new URL("../lib/island-outlines.json", import.meta.url);
const outlines = world ? JSON.parse(await readFile(output, "utf8")) : {};
for (const [id, render] of Object.entries(renders)) {
  if (world && id !== world) continue;
  const { data } = await sharp(fileURLToPath(new URL(`../public${render.src}`, import.meta.url)))
    .resize(WIDTH, HEIGHT, { fit: "fill" }).ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true });
  const bands = [];
  for (let top = 0; top < HEIGHT; top += BAND) {
    let left = WIDTH, right = -1;
    for (let y = top; y < Math.min(top + BAND, HEIGHT); y++) {
      for (let x = 0; x < WIDTH; x++) {
        if (data[y * WIDTH + x] > OPAQUE) { if (x < left) left = x; if (x > right) right = x; }
      }
    }
    if (right >= 0) bands.push({ top, bottom: Math.min(top + BAND, HEIGHT), left, right });
  }
  const clampX = x => Math.max(0, Math.min(WIDTH, x)), clampY = y => Math.max(0, Math.min(HEIGHT, y));
  const right = bands.flatMap((band, index) => [
    [clampX(band.right + PAD), clampY(index === 0 ? band.top - PAD : band.top)],
    [clampX(band.right + PAD), clampY(index === bands.length - 1 ? band.bottom + PAD : band.bottom)],
  ]);
  const left = bands.slice().reverse().flatMap((band, index) => [
    [clampX(band.left - PAD), clampY(index === 0 ? band.bottom + PAD : band.bottom)],
    [clampX(band.left - PAD), clampY(index === bands.length - 1 ? band.top - PAD : band.top)],
  ]);
  // Drop points that sit on a straight run between their neighbours.
  const points = [...right, ...left];
  outlines[id] = points.filter((point, index) => {
    const before = points[(index - 1 + points.length) % points.length], after = points[(index + 1) % points.length];
    return !((before[0] === point[0] && point[0] === after[0]) || (before[1] === point[1] && point[1] === after[1]));
  });
}
await writeFile(output, JSON.stringify(outlines) + "\n");
console.log(Object.fromEntries(Object.entries(outlines).map(([id, points]) => [id, points.length])));
