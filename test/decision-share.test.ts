import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { AuditLog } from "../src/core/audit.ts";
import type { AuditEntry } from "../src/core/audit.ts";
import { decisionShare } from "../src/core/decision-share.ts";
import { Journal } from "../src/core/journal.ts";
import type { JournalRecord } from "../src/core/journal.ts";

const from = new Date("2026-12-08T00:00:00Z");
const to = new Date("2026-12-15T00:00:00Z");
const req = (ts: string, source = "claude-code"): JournalRecord => ({ ts, type: "hook.permission-request", source, data: {} }) as unknown as JournalRecord;
const ans = (ts: string, behavior: string, action = "decision.answer"): AuditEntry => ({ v: 1, seq: 1, ts, actor: "board", action, detail: { behavior }, prev: "", hash: "" });

test("no request: no share, never a made-up number", () => {
  assert.deepEqual(decisionShare([], [], from, to), { from: from.toISOString(), to: to.toISOString(), requests: 0, answered: 0, allowed: 0, denied: 0, sharePct: null });
});

test("counts requests and answers inside the window only", () => {
  const records = [req("2026-12-09T10:00:00Z"), req("2026-12-10T10:00:00Z"), req("2026-12-11T10:00:00Z"), req("2026-12-01T10:00:00Z"), req("2026-12-09T11:00:00Z", "paperclip")];
  const audit = [ans("2026-12-09T10:00:05Z", "allow"), ans("2026-12-10T10:00:05Z", "deny"), ans("2026-12-01T10:00:05Z", "allow"), ans("2026-12-09T10:00:06Z", "allow", "chat.send")];
  assert.deepEqual(decisionShare(records, audit, from, to), { from: from.toISOString(), to: to.toISOString(), requests: 3, answered: 2, allowed: 1, denied: 1, sharePct: 66.7 });
});

test("the script reads a home and prints JSON", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-share-"));
  try {
    const now = new Date();
    new Journal(home).append("hook.permission-request", { hook_event_name: "PermissionRequest" }, { source: "claude-code", at: new Date(now.getTime() - 60_000) });
    new AuditLog(home).append({ actor: "board", action: "decision.answer", target: "x", detail: { behavior: "allow" } }, { at: new Date(now.getTime() - 30_000) });
    const run = spawnSync(process.execPath, ["scripts/decision-share.ts", "--home", home, "--json"], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    const out = JSON.parse(run.stdout);
    assert.deepEqual([out.requests, out.answered, out.sharePct], [1, 1, 100]);
    assert.equal(spawnSync(process.execPath, ["scripts/decision-share.ts", "--days", "0"]).status, 2);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
