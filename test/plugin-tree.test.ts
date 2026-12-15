import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { PluginTreeError, treeHash } from "../src/core/plugin-tree.ts";

function folder(files: Record<string, string>): string {
  const root = mkdtempSync(path.join(tmpdir(), "zen-tree-"));
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    writeFileSync(path.join(root, rel), text);
  }
  return root;
}

describe("plugin tree hash (P4-017)", () => {
  it("is the same whatever order the files were written in", () => {
    const a = treeHash(folder({ "package.json": "{}", "src/a.js": "a", "src/b.js": "b" }));
    const b = treeHash(folder({ "src/b.js": "b", "src/a.js": "a", "package.json": "{}" }));
    assert.equal(a.hash, b.hash);
    assert.match(a.hash, /^[0-9a-f]{64}$/);
    assert.deepEqual(a.files.map((f) => f.path), ["package.json", "src/a.js", "src/b.js"]);
  });

  it("changes with one byte, a renamed file or a new file, and skips .git", () => {
    const base = treeHash(folder({ "index.js": "x", "lib/u.js": "u" })).hash;
    assert.notEqual(treeHash(folder({ "index.js": "y", "lib/u.js": "u" })).hash, base);
    assert.notEqual(treeHash(folder({ "main.js": "x", "lib/u.js": "u" })).hash, base);
    assert.notEqual(treeHash(folder({ "index.js": "x", "lib/u.js": "u", "extra.js": "" })).hash, base);
    assert.equal(treeHash(folder({ "index.js": "x", "lib/u.js": "u", ".git/HEAD": "ref" })).hash, base);
  });

  it("refuses a link instead of following it", (t) => {
    const root = folder({ "index.js": "x" });
    try {
      symlinkSync(tmpdir(), path.join(root, "out"), "junction");
    } catch {
      t.skip("cannot create a link here");
      return;
    }
    assert.throws(() => treeHash(root), PluginTreeError);
  });
});
