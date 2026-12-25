import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { link, lstat, readFile, rename, rm, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

async function stage(file, bytes, publish) {
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, bytes, { flag: "wx" });
    await publish(temp, file);
  } finally {
    await rm(temp, { force: true });
  }
}

// Linking the staged file creates a new URL without overwriting existing
// bytes. A mismatch can be a local edit or a hash collision.
export async function publishAsset(file, bytes) {
  try {
    await stage(file, bytes, link);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    if (!(await lstat(file)).isFile() || !(await readFile(file)).equals(bytes)) {
      throw new Error(`Refusing to overwrite changed asset ${file}`);
    }
  }
}

export async function publishManifest(file, data) {
  await stage(file, JSON.stringify(data, null, 2) + "\n", rename);
}

// Only retire a previous manifest entry with the expected name and original
// bytes. Unknown ownership, Git errors and search errors all keep the file.
export async function retireAsset(root, src, pattern, createdThisRun = false) {
  if (typeof src !== "string" || !pattern.test(src)) return;
  const file = path.join(root, "public", src);
  const run = (command, args) => spawnSync(command, args, { cwd: root, encoding: "utf8" });
  if (run("grep", ["-rFl", "--", path.basename(file), "lib", "components", "app"]).status !== 1) return;
  const status = run("git", ["--no-optional-locks", "status", "--porcelain", "--untracked-files=all", "--ignored", "--", file]);
  if (status.status !== 0) return;
  if (status.stdout) {
    if (!createdThisRun || status.stdout !== `?? public${src}\n`) return;
  } else if (run("git", ["ls-files", "--error-unmatch", "--", file]).status !== 0) return;
  if (!(await lstat(file)).isFile()) return;
  const hash = createHash("sha256").update(await readFile(file)).digest("hex").slice(0, 8);
  if (!path.parse(file).name.endsWith(`-${hash}`)) return;
  await unlink(file);
  console.log(`Removed superseded asset ${src}`);
}
