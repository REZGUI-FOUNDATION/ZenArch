import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { AuditLog } from "../src/core/audit.ts";
import { auditView } from "../src/server/audit-route.ts";

test("an empty home has no entries and a clean check", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-audit-"));
  try {
    assert.deepEqual(auditView(home), { verify: { ok: true, count: 0 }, entries: [] });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("entries come newest first across days, capped, with the chain check", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-audit-"));
  try {
    const log = new AuditLog(home);
    log.append({ actor: "board", action: "a1" }, { at: new Date("2026-12-12T10:00:00Z") });
    log.append({ actor: "board", action: "a2" }, { at: new Date("2026-12-13T09:00:00Z") });
    log.append({ actor: "zenarch", action: "a3", target: "x" }, { at: new Date("2026-12-13T10:00:00Z") });
    const view = auditView(home, 2);
    assert.deepEqual(view.entries.map((e) => e.action), ["a3", "a2"]);
    assert.deepEqual(view.verify, { ok: true, count: 3 });
    const day = readdirSync(path.join(home, "audit")).sort().at(-1)!;
    appendFileSync(path.join(home, "audit", day), "not json\n");
    const broken = auditView(home);
    assert.equal(broken.verify.ok, false);
    assert.equal(broken.entries.length, 3);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
