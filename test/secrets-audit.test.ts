import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { Journal } from "../src/core/journal.ts";
import { auditSecretsWritten, type Places } from "../src/core/secrets-audit.ts";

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

  it("reads only what is new, loses nothing when a round fails, and reads a smaller file again", () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-secaudit-"));
    const journal = new Journal(home);
    const now = new Date();
    const places: Places = new Map();
    const told: string[] = [];
    const audit = (e: { target?: string }) => void told.push(e.target ?? "");
    const wrote = (name: string) => journal.append("secret.written", { session_id: "s", file_path: `/w/${name}`, kinds: ["k"] }, { at: now });
    const place = () => places.get(now.toISOString().slice(0, 10))?.cursor.offset;
    wrote("one");
    assert.equal(auditSecretsWritten(home, now, audit, places), 1);
    const first = place()!;
    assert.ok(first > 0);
    wrote("two");
    assert.throws(() => auditSecretsWritten(home, now, () => { throw new Error("the audit log is full"); }, places), /full/);
    assert.equal(place(), first, "a failed round keeps its place");
    assert.equal(auditSecretsWritten(home, now, audit, places), 1);
    assert.deepEqual(told, ["one", "two"]);
    const file = path.join(home, "events", `${now.toISOString().slice(0, 10)}.jsonl`);
    writeFileSync(file, "");
    wrote("three");
    assert.equal(auditSecretsWritten(home, now, audit, places), 1, "a session was forgotten: the file is shorter");
    assert.deepEqual(told, ["one", "two", "three"]);
  });
});
