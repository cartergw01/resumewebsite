// Export a relit twin of an island's still with exactly the night render's
// crop, so both share one set of interaction anchors and switching between
// them is a pure crossfade: Work by day, or the study and workshop with their
// lights off, or the study with its notebook lifted away for the Writing entry.
// node scripts/blender/export_variant.mjs RAW_DIRECTORY WORLD day|dark|lifted|lifted-dark
import { readFile } from "node:fs/promises";
import { publishAsset, publishManifest, retireAsset } from "../asset-files.mjs";
import path from "node:path";
import { createHash } from "node:crypto";
import sharp from "sharp";

const [input, world = "work", variant = "day"] = process.argv.slice(2);
const KEYS = { day: "daySrc", dark: "darkSrc", lifted: "liftedSrc", "lifted-dark": "liftedDarkSrc" };
if (!input || !["work", "writing", "projects"].includes(world) || !Object.keys(KEYS).includes(variant)) {
  throw new Error("Use: export_variant.mjs RAW_DIRECTORY work|writing|projects day|dark|lifted|lifted-dark");
}
const root = path.resolve(import.meta.dirname, "../..");
const [x, y, width, height] = JSON.parse(await readFile(path.join(root, "lib/island-cameras.json"), "utf8"))[world].crop;
const source = path.join(input, `${world}.png`);
const { width: rawWidth, height: rawHeight } = await sharp(source).metadata();
const scale = rawWidth / 1200;
const image = await sharp(source)
  .extract({ left: Math.round(x * scale), top: Math.round(y * scale), width: Math.round(width * scale), height: Math.round(height * scale) })
  .resize(rawWidth, rawHeight)
  .webp({ quality: 91, alphaQuality: 100, effort: 6 })
  .toBuffer();
const prefix = `island-${world}-${variant}-`;
const name = `${prefix}${createHash("sha256").update(image).digest("hex").slice(0, 8)}.webp`;
const output = path.join(root, "public/blender");
const manifestPath = path.join(root, "lib/blender-islands.json");
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
const previous = manifest[world][KEYS[variant]];
await publishAsset(path.join(output, name), image);
manifest[world][KEYS[variant]] = `/blender/${name}`;
await publishManifest(manifestPath, manifest);
if (previous !== manifest[world][KEYS[variant]]) {
  await retireAsset(root, previous, new RegExp(`^/blender/${prefix}[0-9a-f]{8}\\.webp$`));
}
console.log(`Exported ${world} ${variant} still ${name} with crop ${x},${y} ${width}×${height}`);
