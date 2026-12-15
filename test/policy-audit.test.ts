import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { drainPolicyInbox } from "../src/core/policy-audit.ts";
import { evaluate } from "../src/sensors/policy-engine.mjs";
import { appendInbox, inboxEntry, inboxFile } from "../src/sensors/policy-inbox.mjs";

const dirs: string[] = [];
const tempHome = () => {
  const dir = mkdtempSync(path.join(tmpdir(), "zenarch-inbox-"));
  dirs.push(dir);
  return dir;
};
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const auditText = (home: string) => readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");

describe("policy decisions in the audit log (P2-037)", () => {
  it("an inbox line has the rule, mode and source, and no command text", () => {
    const r = evaluate({ tool: "Bash", input: { command: "cat ~/.claude/.credentials.json" }, cwd: "/w", home: "/u", mode: "godmode" });
    const e = inboxEntry(r, { session: "s1", tool: "Bash", mode: "godmode", source: "agent", hook: "PreToolUse" }, new Date("2026-12-15T10:00:00Z"));
    assert.deepEqual(JSON.parse(JSON.stringify(e)), { v: 1, ts: "2026-12-15T10:00:00.000Z", session: "s1", tool: "Bash", mode: "godmode", source: "agent", hook: "PreToolUse", decision: "deny", level: "L4", kind: "read", rule: "D1" });
    assert.doesNotMatch(JSON.stringify(e), /credentials/);
  });

  it("the server moves deny, ask and remembered allows to the chained audit log, then empties the inbox", () => {
    const home = tempHome();
    const ctx = { session: "s1", tool: "Bash", mode: "normal", source: "agent", hook: "PreToolUse" };
    appendInbox(home, inboxEntry({ decision: "deny", level: "L4", kind: "run-shell", rule: "D5" }, ctx));
    appendInbox(home, inboxEntry({ decision: "ask", level: "L3", kind: "git-push", rule: "mode:normal" }, ctx));
    appendInbox(home, inboxEntry({ decision: "allow", level: "L2", kind: "run-shell", rule: "approval:a1" }, { ...ctx, hook: "PermissionRequest" }));
    appendInbox(home, inboxEntry({ decision: "allow", level: "L0", kind: "read", rule: "mode:normal" }, ctx));
    writeFileSync(inboxFile(home), `${readFileSync(inboxFile(home), "utf8")}{"torn`);
    assert.equal(drainPolicyInbox(home), 3);
    const text = auditText(home);
    assert.deepEqual([...text.matchAll(/"action":"([^"]+)"/g)].map((m) => m[1]), ["policy.deny", "policy.ask", "policy.allow-remembered"]);
    assert.match(text, /"actor":"agent:s1".*"rule":"D5"/);
    assert.deepEqual(new AuditLog(home).verify(), { ok: true, count: 3 });
    assert.equal(existsSync(inboxFile(home)), false);
    assert.deepEqual(readdirSync(path.join(home, "policy")), []);
    assert.equal(drainPolicyInbox(home), 0, "nothing twice");
  });

  it("a file left by a crash is moved at the next run", () => {
    const home = tempHome();
    appendInbox(home, inboxEntry({ decision: "deny", level: "L4", kind: "read", rule: "D1" }, {}));
    const moved = path.join(home, "policy", "inbox.1.moving");
    writeFileSync(moved, readFileSync(inboxFile(home)));
    rmSync(inboxFile(home));
    assert.equal(drainPolicyInbox(home), 1);
    assert.equal(existsSync(moved), false);
  });
});
