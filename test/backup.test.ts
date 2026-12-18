import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { backupHome, skipped, stamp } from "../src/core/backup.ts";
import { Journal } from "../src/core/journal.ts";

function home(): string {
  const h = mkdtempSync(path.join(tmpdir(), "zen-backup-h-"));
  new Journal(h).append("hook.session-start", { session_id: "s1", cwd: "/work/site" }, { source: "claude-code" });
  new AuditLog(h).append({ actor: "test", action: "demo.step" });
  mkdirSync(path.join(h, "control"));
  writeFileSync(path.join(h, "control", "autonomy.json"), '{"v":1,"rules":[]}\n');
  for (const f of ["index.db", "index.db-wal", "local-model.key", "local-model.gw2.key", "server.json", "auth-token", "x.tmp"]) writeFileSync(path.join(h, f), "secret or rebuildable");
  return h;
}

describe("backup of the data home (P4-046)", () => {
  it("copies the home with a sha256 list, leaving out the index, keys and running state", () => {
    const h = home();
    const dest = mkdtempSync(path.join(tmpdir(), "zen-backup-d-"));
    const now = new Date(Date.UTC(2026, 11, 15, 10, 30, 0, 123));
    const { folder, manifest } = backupHome(h, dest, now);
    assert.equal(path.basename(folder), "zenarch-backup-2026-12-15T10-30-00Z");
    const paths = manifest.files.map((f) => f.path);
    assert.ok(paths.includes("control/autonomy.json"));
    assert.ok(paths.some((p) => p.startsWith("events/")));
    assert.ok(paths.some((p) => p.startsWith("audit/")));
    for (const p of ["index.db", "index.db-wal", "local-model.key", "local-model.gw2.key", "server.json", "auth-token", "x.tmp"]) {
      assert.ok(!paths.includes(p), p);
      assert.equal(existsSync(path.join(folder, p)), false, p);
    }
    for (const f of manifest.files) assert.equal(createHash("sha256").update(readFileSync(path.join(folder, f.path))).digest("hex"), f.sha256);
    assert.deepEqual(JSON.parse(readFileSync(path.join(folder, "backup.json"), "utf8")), manifest);
  });

  it("makes a destination folder that does not exist yet", () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-bk-home-"));
    const dest = path.join(mkdtempSync(path.join(tmpdir(), "zen-bk-dest-")), "new", "deeper");
    writeFileSync(path.join(home, "server.json"), "{}");
    const { folder } = backupHome(home, dest, new Date("2026-12-18T10:00:00Z"));
    assert.equal(existsSync(folder), true);
  });

  it("refuses a destination inside the home and an existing backup folder", () => {
    const h = home();
    assert.throws(() => backupHome(h, h), /outside the data home/);
    const dest = mkdtempSync(path.join(tmpdir(), "zen-backup-d-"));
    const now = new Date();
    backupHome(h, dest, now);
    assert.throws(() => backupHome(h, dest, now), /EEXIST/);
  });

  it("names what it skips", () => {
    assert.equal(skipped("events/2026-12-15.jsonl"), false);
    assert.equal(skipped("index.db-shm"), true);
    assert.equal(skipped("chat/s1/inbox.jsonl"), false);
    assert.equal(stamp(new Date(Date.UTC(2026, 0, 2, 3, 4, 5))), "2026-01-02T03-04-05Z");
  });
});
