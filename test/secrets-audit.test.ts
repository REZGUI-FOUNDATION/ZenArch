import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { Journal } from "../src/core/journal.ts";
import { auditSecretsWritten } from "../src/core/secrets-audit.ts";

describe("audit of secrets written (P4-060)", () => {
  it("each secret.written line becomes one audit entry, once, without the path", () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-secaudit-"));
    const journal = new Journal(home);
    const now = new Date();
    journal.append("secret.written", { session_id: "s1", file_path: "/home/me/work/site/.env", kinds: ["anthropic-key"] }, { source: "claude-code", at: now });
    journal.append("hook.post-tool-use", { session_id: "s1" }, { source: "claude-code", at: now });
    const log = new AuditLog(home);
    const audit = (e: { action: string; target?: string; detail?: unknown }) => void log.append({ actor: "zenarch", ...e });
    assert.equal(auditSecretsWritten(home, now, audit), 1);
    assert.equal(auditSecretsWritten(home, now, audit), 0, "never twice, also after a restart (control state)");
    journal.append("secret.written", { session_id: "s2", file_path: "C:\\work\\keys.txt", kinds: ["github-token"] }, { source: "claude-code", at: now });
    assert.equal(auditSecretsWritten(home, now, audit), 1);
    const text = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
    assert.equal((text.match(/"action":"secret\.written"/g) ?? []).length, 2);
    assert.match(text, /"target":"\.env"/);
    assert.match(text, /"target":"keys\.txt"/);
    assert.equal(text.includes("/home/me"), false, "no full path in the audit");
    assert.deepEqual(log.verify(), { ok: true, count: 2 });
  });
});
