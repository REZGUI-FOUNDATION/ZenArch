// Milestone M3-D (P3-043): an action the policy engine denies is refused, writes nothing but its audit line,
// and the caller gets the reason.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { saveAutonomy } from "../src/core/autonomy-store.ts";
import { requestAction } from "../src/core/request-action.ts";
import { listLocks } from "../src/sensors/locks.mjs";

const human = { kind: "human" } as const;
const agent = { kind: "agent", id: "session:abc" } as const;
const at = new Date("2026-12-15T10:00:00Z");
const audit = (home: string) =>
  readdirSync(path.join(home, "audit")).flatMap((f) => readFileSync(path.join(home, "audit", f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { action: string; target: string; detail: Record<string, unknown> }));
const files = (home: string) => readdirSync(path.join(home, "control")).sort();

for (const [name, setup, rule] of [
  ["an autonomy rule that says deny", (home: string) => saveAutonomy(home, human, [{ agent: "session:abc", kind: "call-mcp-tool", decision: "deny" }], at), /^autonomy:0$/],
  ["the personal deny list", (home: string) => {
    saveAutonomy(home, human, [{ agent: "session:abc", kind: "call-mcp-tool", decision: "allow" }], at);
    writeFileSync(path.join(home, "control", "deny.json"), JSON.stringify({ v: 1, entries: [{ tool: "mcp__zenarch__task_create", text: "deploy" }] }));
  }, /^personal:0$/],
] as const) {
  test(`M3-D: an action refused by ${name} writes only its audit line`, async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-denied-"));
    setup(home);
    const before = files(home);
    const lines = audit(home).length;

    const out = await requestAction({ kind: "task.create", params: { title: "Deploy the site" }, source: agent }, { home, now: at });

    assert.equal(out.outcome, "refused");
    assert.match(out.rule, rule);
    assert.ok("why" in out && /^Refused/.test(out.why), "the caller gets the reason");
    assert.deepEqual(files(home), before, "no control file was written");
    assert.equal(existsSync(path.join(home, "control", "tasks.jsonl")), false);
    const added = audit(home).slice(lines);
    assert.equal(added.length, 1, "exactly one audit line");
    assert.equal(added[0]?.action, "action.deny");
    assert.equal(added[0]?.detail["kind"], "task.create");
    assert.match(String(added[0]?.detail["rule"]), rule);
  });
}

test("M3-D: a denied lock is not taken", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-denied-"));
  saveAutonomy(home, human, [{ agent: "session:abc", kind: "call-mcp-tool", decision: "deny" }], at);
  const out = await requestAction({ kind: "lock.take", target: path.join(home, "work", "a.ts"), source: agent }, { home, now: at });
  assert.equal(out.outcome, "refused");
  assert.deepEqual(listLocks(home, at), []);
  assert.deepEqual(audit(home).filter((l) => l.action.startsWith("action.")).map((l) => l.action), ["action.deny"]);
});
