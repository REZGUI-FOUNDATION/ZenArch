import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { acceptPlugin, readLock, rollbackPlugin } from "../src/core/plugin-lock.ts";

const temp = (p: string) => mkdtempSync(path.join(tmpdir(), p));
function plugin(version: string, license = "MIT"): string {
  const dir = temp("zen-lockbh-p-");
  writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "demo", license, main: "index.js", zenarch: { name: "demo", version, kind: "automation" } }));
  writeFileSync(path.join(dir, "index.js"), "export default { activate() {} };");
  return dir;
}

test("rollback works when the plugin holds a nested .git folder (#783)", () => {
  const home = temp("zen-lockbh-h-");
  const first = plugin("1.0.0");
  mkdirSync(path.join(first, "sub", ".git"), { recursive: true });
  writeFileSync(path.join(first, "sub", ".git", "x"), "nested");
  mkdirSync(path.join(first, ".git"));
  writeFileSync(path.join(first, ".git", "HEAD"), "ref: refs/heads/main\n");
  try {
    const a = acceptPlugin(home, first);
    assert.equal(existsSync(path.join(a.entry.copy!, "sub", ".git", "x")), true, "the nested .git is kept, it is part of the tree hash");
    assert.equal(existsSync(path.join(a.entry.copy!, ".git")), false, "the top .git is still left out");
    acceptPlugin(home, plugin("1.1.0"));
    assert.equal(rollbackPlugin(home, "demo").version, "1.0.0");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the lock records the whole SPDX license expression (#793)", () => {
  const home = temp("zen-lockbh-h-");
  try {
    acceptPlugin(home, plugin("1.0.0", "MIT OR Apache-2.0"));
    assert.equal(readLock(home).plugins["demo"]?.license, "MIT OR Apache-2.0");
    acceptPlugin(home, plugin("1.1.0", "MIT"));
    assert.equal(readLock(home).plugins["demo"]?.license, "MIT");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
