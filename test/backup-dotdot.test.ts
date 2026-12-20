import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { backupHome } from "../src/core/backup.ts";

test("a destination folder named `..x` inside the data home is refused (#785)", () => {
  const h = mkdtempSync(path.join(tmpdir(), "zen-backup-dd-"));
  try {
    mkdirSync(path.join(h, "control"));
    writeFileSync(path.join(h, "control", "autonomy.json"), '{"v":1,"rules":[]}\n');
    for (const name of ["..bk", "...x"]) {
      assert.throws(() => backupHome(h, path.join(h, name)), /outside the data home/, name);
    }
    assert.throws(() => backupHome(h, h), /outside the data home/);
    const out = mkdtempSync(path.join(tmpdir(), "zen-backup-dd-out-"));
    assert.ok(backupHome(h, out).folder.startsWith(out), "a folder outside the home still works");
    rmSync(out, { recursive: true, force: true });
    const sibling = `${h}..x`;
    assert.ok(backupHome(h, sibling).folder.startsWith(sibling), "a sibling whose name starts with the home name is outside");
    rmSync(sibling, { recursive: true, force: true });
  } finally {
    rmSync(h, { recursive: true, force: true });
  }
});
