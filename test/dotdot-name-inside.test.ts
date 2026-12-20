import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { parseManifest } from "../src/core/manifest.ts";
import { fsGrants, IsolationError } from "../src/core/plugin-flags.ts";
import { handle } from "../src/sensors/lock.mjs";
import { listLocks } from "../src/sensors/locks.mjs";

test("a plugin write path named `..x` inside the data folder is granted; `../x` is still refused (same flaw as #785)", () => {
  const root = path.resolve("/zen");
  const paths = { pluginDir: path.join(root, "p"), dataDir: path.join(root, "data"), shim: path.join(root, "shim.mjs"), userHome: path.resolve("/home/u") };
  const m = (fs: string[]) => parseManifest({ name: "demo", version: "1.0.0", kind: "automation", permissions: { fs, exec: [] } });
  assert.deepEqual(fsGrants(m(["write:..cache", "write:...x/y"]), paths).write, [path.join(paths.dataDir, "..cache"), path.join(paths.dataDir, "...x", "y")]);
  for (const spec of ["..", "../x", "a/../../x"]) assert.throws(() => fsGrants(m([`write:${spec}`]), paths), IsolationError, spec);
});

test("the lock hook locks a file whose name starts with `..` inside the project (same flaw as #785)", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-lock-dotdot-"));
  const cwd = path.join(home, "project");
  const edit = (session: string, file: string) => JSON.stringify({ session_id: session, cwd, hook_event_name: "PreToolUse", tool_name: "Edit", tool_input: { file_path: file } });
  const now = new Date("2026-12-20T10:00:00Z");
  try {
    const file = path.join(cwd, "..env.local");
    assert.equal(handle(edit("A", file), home, now), "");
    assert.equal(listLocks(home, now).length, 1, "the lock is taken");
    assert.notEqual(handle(edit("B", file), home, now), "", "another session is refused");
    assert.equal(handle(edit("B", path.join(home, "outside.txt")), home, now), "", "a file outside the project is still ignored");
    assert.equal(listLocks(home, now).length, 1);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
