// Milestone M4-G, first half (task P4-047): a restore brings back the same state.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { backupHome } from "../src/core/backup.ts";
import { Journal } from "../src/core/journal.ts";
import { restoreHome } from "../src/core/restore.ts";
import { buildSitrep } from "../src/core/sitrep.ts";

const t0 = new Date(Date.UTC(2026, 11, 15, 10, 0));
const later = new Date(Date.UTC(2026, 11, 15, 12, 0));
const report = (home: string) => JSON.stringify(buildSitrep(new Journal(home).readAll().records, { from: t0, to: later }));

function home(): string {
  const h = path.join(mkdtempSync(path.join(tmpdir(), "zen-restore-")), "home");
  const j = new Journal(h);
  j.append("hook.session-start", { hook_event_name: "SessionStart", session_id: "s1", cwd: "/work/site" }, { source: "claude-code", at: new Date(t0.getTime() + 60_000) });
  j.append("hook.user-prompt-submit", { hook_event_name: "UserPromptSubmit", session_id: "s1", cwd: "/work/site" }, { source: "claude-code", at: new Date(t0.getTime() + 120_000) });
  new AuditLog(h).append({ actor: "test", action: "demo.step" }, { at: new Date(t0.getTime() + 180_000) });
  writeFileSync(path.join(h, "local-model.key"), "this-pc-key");
  return h;
}

describe("restore (P4-047, milestone M4-G)", () => {
  it("brings back the same state, keeps the old home aside and this PC's keys", () => {
    const h = home();
    const before = report(h);
    const { folder } = backupHome(h, path.dirname(h), t0);
    new Journal(h).append("hook.session-start", { hook_event_name: "SessionStart", session_id: "s2", cwd: "/work/other" }, { source: "claude-code", at: new Date(t0.getTime() + 600_000) });
    assert.notEqual(report(h), before);
    const r = restoreHome(folder, h, later);
    assert.equal(report(h), before, "same situation report as at the backup");
    assert.ok(r.aside && existsSync(path.join(r.aside, "events")), "the old home is kept aside");
    assert.equal(readFileSync(path.join(h, "local-model.key"), "utf8"), "this-pc-key");
    assert.deepEqual(new AuditLog(h).verify(), { ok: true, count: 2 }, "the restored chain verifies with the restore entry");
  });

  it("refuses a changed backup and a running ZenArch, changing nothing", () => {
    const h = home();
    const { folder, manifest } = backupHome(h, path.dirname(h), t0);
    writeFileSync(path.join(folder, ...manifest.files[0]!.path.split("/")), "tampered");
    assert.throws(() => restoreHome(folder, h, later), /changed since the backup/);
    const good = backupHome(h, path.dirname(h), later).folder;
    writeFileSync(path.join(h, "server.json"), "{}");
    assert.throws(() => restoreHome(good, h, later), /ZenArch is running/);
    assert.equal(existsSync(`${h}.before-restore-2026-12-15T12-00-00Z`), false);
  });
});
