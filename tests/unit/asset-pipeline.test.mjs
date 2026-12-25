import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { Document, NodeIO } from "@gltf-transform/core";
import sharp from "sharp";

const repo = path.resolve(import.meta.dirname, "../..");
function fixture(t) {
  const root = mkdtempSync(path.join(tmpdir(), "island-assets-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = name => path.join(root, name);
  const copy = name => {
    mkdirSync(path.dirname(file(name)), { recursive: true });
    copyFileSync(path.join(repo, name), file(name));
  };
  const put = (name, data) => {
    mkdirSync(path.dirname(file(name)), { recursive: true });
    writeFileSync(file(name), typeof data === "string" ? data : JSON.stringify(data));
  };
  const read = name => JSON.parse(readFileSync(file(name), "utf8"));
  const run = (script, ...args) => {
    copy(script);
    const result = spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  };
  symlinkSync(path.join(repo, "node_modules"), file("node_modules"), "dir");
  copy("scripts/asset-files.mjs");
  return { root, file, copy, put, read, run };
}

test("Writing preparation rejects a stale frame or a misnumbered set of 48 before publishing", t => {
  const { file, put, run } = fixture(t);
  put("raw/writing.png", "still");
  for (let i = 1; i <= 48; i++) put(`raw/writing-frames/${i}.png`, "frame");
  const first = file("raw/writing-frames/1.png");
  const prepare = () => run("scripts/blender/prepare_islands.mjs", "raw", "web", "--world", "writing");
  utimesSync(first, 0, 0);
  assert.throws(prepare, /1.png predates the still/);
  renameSync(first, file("raw/writing-frames/0.png"));
  assert.throws(prepare, /Missing Writing frame 1.png/);
  assert.ok(!existsSync(file("web/writing.png")));
});

test("Writing exports report only real loop pairs and preserve the other lifted variant", async t => {
  const { file, put, read, run } = fixture(t);
  const manifest = "lib/blender-islands.json";
  put(manifest, {});
  put("lib/island-cameras.json", { writing: { crop: [0, 0, 1200, 800] } });
  put("raw/writing.json", {});
  await sharp({ create: { width: 30, height: 20, channels: 4, background: "black" } }).png().toFile(file("raw/writing.png"));
  const exportStill = () => run("scripts/blender/export_islands.mjs", "raw", "--world", "writing");
  assert.doesNotMatch(exportStill(), /Writing loop/);
  put("raw/writing-loop.mov", "mov");
  put("raw/writing-loop.webm", "webm");
  assert.match(exportStill(), /including the Writing loop/);
  const variant = name => run("scripts/blender/export_variant.mjs", "raw", "writing", name);
  variant("lifted-dark");
  const dark = read(manifest).writing.liftedDarkSrc;
  put("public/blender/island-writing-lifted-draft.webp", "draft");
  variant("lifted");
  const { writing } = read(manifest);
  assert.equal(writing.liftedDarkSrc, dark);
  assert.ok(existsSync(file("public" + dark)));
  assert.ok(existsSync(file("public/blender/island-writing-lifted-draft.webp")));
  put("public" + writing.liftedSrc, "local edits");
  assert.throws(() => variant("lifted"), /Refusing to overwrite changed asset/);
  assert.deepEqual(read(manifest).writing, writing);
  assert.equal(readFileSync(file("public" + writing.liftedSrc), "utf8"), "local edits");
});

test("office generation keeps unrelated art and preserves the old manifest if publication fails", t => {
  const { copy, file, put, read, run } = fixture(t);
  for (const name of ["logos/contrary.svg", "logos/slug-fund.svg", "logos/korobra-capital.png", "logos/886-studios.png", "ikigai-batch.jpg"]) copy("public/" + name);
  const manifest = "lib/office-art.json";
  put(manifest, {});
  put("public/office/palette.png", "palette");
  const draw = () => run("scripts/office/draw_office.mjs");
  draw();
  assert.equal(readFileSync(file("public/office/palette.png"), "utf8"), "palette");
  const worker = "public" + read(manifest).worker;
  put(worker, "local edits");
  const old = { worker: "/office/worker-deadbeef.png" };
  put("public" + old.worker, "old");
  put(manifest, old);
  assert.throws(draw, /Refusing to overwrite changed asset/);
  assert.deepEqual(read(manifest), old);
  assert.equal(readFileSync(file(worker), "utf8"), "local edits");
  assert.equal(readFileSync(file("public" + old.worker), "utf8"), "old");
});

test("a second workshop model failing to compress keeps the first source and old manifest", async t => {
  const { root, file, copy, put } = fixture(t);
  const doc = new Document();
  const positions = doc.createAccessor().setBuffer(doc.createBuffer()).setType("VEC3")
    .setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]));
  const mesh = doc.createMesh().addPrimitive(doc.createPrimitive().setAttribute("POSITION", positions));
  doc.createScene().addChild(doc.createNode().setMesh(mesh));
  const bytes = Buffer.from(await new NodeIO().writeBinary(doc));
  const src = `/workshop/first-${createHash("sha256").update(bytes).digest("hex").slice(0, 8)}.glb`;
  mkdirSync(file("public/workshop"), { recursive: true });
  writeFileSync(file("public" + src), bytes);
  const manifest = "lib/workshop-curios.json";
  put(manifest, { first: { src }, second: { src: "/workshop/second-deadbeef.glb" } });
  const old = readFileSync(file(manifest));
  const script = "scripts/blender/compress_workshop_curios.mjs";
  copy(script);
  const result = spawnSync(process.execPath, [script], { cwd: root, encoding: "utf8" });
  assert.match(result.stdout, /first:/);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /second-deadbeef\.glb/);
  assert.deepEqual(readFileSync(file(manifest)), old);
  assert.deepEqual(readFileSync(file("public" + src)), bytes);
});

test("the pipeline only retires unchanged tracked assets of the selected island", t => {
  const { root, file, copy, put } = fixture(t);
  const hash = createHash("sha256").update("art").digest("hex").slice(0, 8);
  const asset = prefix => {
    const src = `/blender/${prefix}-${hash}.webp`;
    put("public" + src, "art");
    return src;
  };
  const writing = { src: asset("island-writing"), darkSrc: asset("island-writing-dark"), liftedSrc: asset("island-writing-lifted"), depthSrc: asset("depth-writing") };
  const work = { src: asset("island-work") };
  const extra = asset("island-writing-lifted-dark");
  put("before/blender-islands.json", { work, writing });
  put("before/island-flight-assets.json", {});
  put("before/hoop-shot.json", {});
  put("lib/current.json", { stillUsed: writing.depthSrc });
  put("components/test", "");
  put("app/test", "");
  // Simulate tracked, modified and untracked states without touching a Git index.
  put("bin/git", `#!/bin/sh
case "$*" in
  *status*lifted*) echo "?? untracked" ;;
  *status*dark*) echo " M dirty" ;;
  *ls-files*|*status*) exit 0 ;;
  *) exit 1 ;;
esac
`);
  chmodSync(file("bin/git"), 0o755);
  const script = "scripts/blender/retire_assets.mjs";
  copy(script);
  const result = spawnSync(process.execPath, [script, "before", "writing"], {
    cwd: root, env: { ...process.env, PATH: file("bin") + path.delimiter + process.env.PATH }, encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(!existsSync(file("public" + writing.src)));
  for (const src of [writing.darkSrc, writing.liftedSrc, writing.depthSrc, extra, work.src]) assert.ok(existsSync(file("public" + src)), src);
});

test("retracing an island updates its hit area without reading another island's artwork", async t => {
  const { file, put, read, run } = fixture(t);
  const work = [[10, 10], [20, 20], [20, 10]];
  put("lib/blender-islands.json", { work: { src: "/missing.webp" }, projects: { src: "/projects.png" } });
  put("lib/island-outlines.json", { work, projects: [] });
  mkdirSync(file("public"));
  await sharp({ create: { width: 1200, height: 800, channels: 4, background: "black" } })
    .png().toFile(file("public/projects.png"));
  run("scripts/island-outlines.mjs", "--world", "projects");
  const outlines = read("lib/island-outlines.json");
  assert.deepEqual(outlines.work, work);
  assert.deepEqual(outlines.projects, [[1200, 0], [1200, 800], [0, 800], [0, 0]]);
});

test("snapshot comparisons report trailing elements, unmatched files and the screenshot tolerance", t => {
  const { copy, put, run } = fixture(t);
  copy("audit/css-cleanup/snapshots.mjs");
  put("before/page.styles.json", [["BODY", ""]]);
  put("after/page.styles.json", [["BODY", ""], ["DIV", ""]]);
  put("after/new.styles.json", []);
  put("before/old.styles.json", []);
  put("after/new.png", "");
  const styles = run("audit/css-cleanup/stylediff.mjs", "before", "after");
  const both = run("audit/css-cleanup/diff.mjs", "before", "after");
  for (const output of [styles, both]) {
    assert.match(output, /new.styles.json only after/);
    assert.match(output, /old.styles.json only before/);
  }
  assert.match(styles, /only after: DIV/);
  assert.match(styles, /unmatched: 1/);
  assert.match(both, /element count 1 vs 2/);
  assert.match(both, /new.png only after/);
  assert.match(both, /RGB difference ≤ 24 per pixel, alpha ignored/);
});
