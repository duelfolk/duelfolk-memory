import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("arena-md CSS 副本与 src 源一致（how-to-play 等原样页引用 public/css）", () => {
  for (const f of ["arena-md-shell.css", "arena-md-lobby.css"]) {
    const src = fs.readFileSync(path.join(ROOT, "src/styles", f), "utf8");
    const copy = fs.readFileSync(path.join(ROOT, "public/css", f), "utf8");
    assert.equal(copy, src, `${f} 已漂移，请运行 node scripts/sync-arena-css.mjs（build 已内置）`);
  }
});
