// Task P5-044: file claims. A claim is the action `lock.take` of requestAction (P3-040), which already passes the
// bus, the policy engine and the audit log, and takes the same lock file the edit hook uses (docs/locks.md). This
// file adds no code: it proves the promise "a second claim on the same file is refused" for two agent sessions, in
// both doors (the action and the edit hook), with the reason, the audit lines and the policy gate.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { saveAutonomy } from "../src/core/autonomy-store.ts";
import { requestAction } from "../src/core/request-action.ts";
import { handle } from "../src/sensors/lock.mjs";
import { LEASE_MS, listLocks } from "../src/sensors/locks.mjs";

const human = { kind: "human" } as const;
const first = { kind: "agent", id: "session:aaa" } as const;
const second = { kind: "agent", id: "session:bbb" } as const;
const at = new Date("2026-12-16T10:00:00Z");
const fresh = () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-claims-"));
  saveAutonomy(home, human, [{ kind: "call-mcp-tool", decision: "allow" }], at);
  return home;
};
const audit = (home: string) => readdirSync(path.join(home, "audit")).flatMap((f) => readFileSync(path.join(home, "audit", f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { action: string; actor: string; detail: Record<string, unknown> }));
const claim = (home: string, source: typeof first | typeof second | typeof human, file: string, now = at) => requestAction({ kind: "lock.take", target: file, source }, { home, now });
const edit = (home: string, session: string, file: string, now = at) =>
  handle(JSON.stringify({ hook_event_name: "PreToolUse", session_id: session, cwd: path.dirname(file), tool_name: "Edit", tool_input: { file_path: file } }), home, now);

describe("file claims (P5-044)", () => {
  it("the second agent's claim on the same file is refused with a reason, and the first keeps the file", async () => {
    const home = fresh();
    const file = path.join(home, "work", "a.ts");
    assert.equal((await claim(home, first, file)).outcome, "done");
    const refused = await claim(home, second, file);
    assert.deepEqual([refused.outcome, "why" in refused ? refused.why : ""], ["failed", "another session holds this file"]);
    assert.deepEqual(listLocks(home, at).map((l) => l.holder), ["aaa"]);
    assert.deepEqual(audit(home).filter((l) => l.action.startsWith("action.")).map((l) => [l.action, l.actor]), [["action.allow", "agent:session:aaa"], ["action.allow", "agent:session:bbb"], ["action.fail", "agent:session:bbb"]]);
    assert.equal((await claim(home, first, file)).outcome, "done", "the holder may claim again");
  });

  it("a claim and an edit are one lock: the edit hook refuses the other session and allows the holder", async () => {
    const home = fresh();
    const file = path.join(home, "work", "b.ts");
    await claim(home, first, file);
    assert.equal(edit(home, "aaa", file), "");
    const out = JSON.parse(edit(home, "bbb", file)) as { hookSpecificOutput: { permissionDecision: string; permissionDecisionReason: string } };
    assert.equal(out.hookSpecificOutput.permissionDecision, "deny");
    assert.match(out.hookSpecificOutput.permissionDecisionReason, /b\.ts is locked by another agent session until/);
    // the other way round: an edit takes the lock, so a later claim by another session is refused
    const other = path.join(home, "work", "c.ts");
    assert.equal(edit(home, "bbb", other), "");
    assert.equal((await claim(home, first, other)).outcome, "failed");
  });

  it("a different file is free, the release frees the file, and an expired claim can be taken over", async () => {
    const home = fresh();
    const file = path.join(home, "work", "d.ts");
    await claim(home, first, file);
    assert.equal((await claim(home, second, path.join(home, "work", "e.ts"))).outcome, "done");
    await requestAction({ kind: "lock.release", target: file, source: first }, { home, now: at });
    assert.equal((await claim(home, second, file)).outcome, "done");
    const later = new Date(at.getTime() + LEASE_MS + 1000);
    assert.equal((await claim(home, first, file, later)).outcome, "done", "the lease ran out");
    assert.deepEqual(listLocks(home, later).filter((l) => l.path === file).map((l) => l.holder), ["aaa"]);
  });

  it("an agent cannot release another session's claim; the human claim is also refused while an agent holds it", async () => {
    const home = fresh();
    const file = path.join(home, "work", "f.ts");
    await claim(home, first, file);
    const steal = await requestAction({ kind: "lock.release", target: file, source: second }, { home, now: at });
    assert.equal(steal.outcome, "failed");
    assert.deepEqual(listLocks(home, at).map((l) => l.holder), ["aaa"]);
    assert.equal((await claim(home, human, file)).outcome, "failed");
  });

  it("through the policy engine: with no rule or a deny rule the claim is not taken at all", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-claims-policy-"));
    const file = path.join(home, "work", "g.ts");
    assert.equal((await claim(home, first, file)).outcome, "asks");
    saveAutonomy(home, human, [{ agent: "session:aaa", kind: "call-mcp-tool", decision: "deny" }], at);
    assert.equal((await claim(home, first, file)).outcome, "refused");
    assert.deepEqual(listLocks(home, at), []);
    assert.deepEqual(audit(home).filter((l) => l.action.startsWith("action.")).map((l) => l.action), ["action.ask", "action.deny"]);
  });
});
