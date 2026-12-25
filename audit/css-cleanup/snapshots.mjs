import { readdirSync } from "node:fs";

export function compareFiles(before, after, suffix, notes) {
  const list = dir => new Set(readdirSync(dir).filter(name => name.endsWith(suffix)));
  const a = list(before), b = list(after), common = [];
  for (const file of new Set([...a, ...b])) {
    if (!a.has(file)) notes.push(`${file} only after`);
    else if (!b.has(file)) notes.push(`${file} only before`);
    else common.push(file);
  }
  return common;
}
