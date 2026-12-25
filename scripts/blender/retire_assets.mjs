// The pipeline saved these manifests before replacing any entries. Never
// infer ownership from a directory listing or a filename prefix alone.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { retireAsset } from "../asset-files.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const [snapshot, ...worlds] = process.argv.slice(2);
const read = async name => JSON.parse(await readFile(path.join(snapshot, `${name}.json`), "utf8"));
const islands = await read("blender-islands");
const flights = await read("island-flight-assets");
const hoop = await read("hoop-shot");
for (const world of worlds) {
  if (!["work", "writing", "projects"].includes(world)) throw new Error(`Unknown world ${world}`);
  const island = islands[world] ?? {};
  const flight = flights[world] ?? {};
  const retire = (src, prefix, extension = "webp") =>
    retireAsset(root, src, new RegExp(`^/blender/${prefix}-[0-9a-f]{8}\\.${extension}$`));
  await retire(island.src, `island-${world}`);
  await retire(island.depthSrc, `depth-${world}`);
  await retire(flight.src, `flight-${world}`, "glb");
  if (world === "work") {
    await retire(island.daySrc, "island-work-day");
    await retire(flight.daySrc, "flight-work-day", "glb");
  } else {
    await retire(island.darkSrc, `island-${world}-dark`);
    for (const [index, src] of (island.lightMasks?.src ?? []).entries()) await retire(src, `light-${world}-${index}`);
    if (world === "writing") {
      await retire(island.liftedSrc, "island-writing-lifted");
      await retire(island.liftedDarkSrc, "island-writing-lifted-dark");
    } else {
      await retire(hoop.lit, "hoop-shot-lit");
      await retire(hoop.dark, "hoop-shot-dark");
    }
  }
}
