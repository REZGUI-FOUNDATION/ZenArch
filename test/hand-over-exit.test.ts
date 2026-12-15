// P2-065, exit condition of milestone M2-F: the replacement rule and the hand-over brief, end to end on a
// data home: a task handed to a lead, a human step, a file lock and an answered permission request.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { startDelegation } from "../src/core/delegations.ts";
import { handOverBrief, handOverFacts, shouldReplace, writeHandOver } from "../src/core/hand-over.ts";
import type { Sitrep } from "../src/core/sitrep.ts";
import { createTask, openStep } from "../src/core/tasks.ts";
import { takeLock } from "../src/sensors/locks.mjs";

const human = { kind: "human" as const };
const OLD = "old-lead-1";

test("at 60 % the core writes a hand-over brief with the old lead's goal, decisions, open steps and files", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zenarch-exit-"));
  try {
    const from = new Date(Date.now() - 60_000);
    const task = createTask(home, human, { title: "Fix login", goal: "The login button does nothing." });
    const other = createTask(home, human, { title: "Not this one", goal: "Someone else's work." });
    startDelegation(home, human, { task: task.id, lead: `session:${OLD}`, via: "channel" });
    startDelegation(home, human, { task: other.id, lead: "session:another-lead", via: "channel" });
    openStep(home, human, task.id, "Sign the release");
    const file = path.join(home, "src-login.ts");
    assert.equal(takeLock(home, file, OLD).ok, true);
    assert.equal(takeLock(home, path.join(home, "theirs.ts"), "another-lead").ok, true);
    const audit = new AuditLog(home);
    audit.append({ actor: "board", action: "decision.answer", target: "d1", detail: { behavior: "allow", tool: "Bash", session: OLD } });
    audit.append({ actor: "board", action: "decision.answer", target: "d2", detail: { behavior: "deny", tool: "Write", session: "another-lead" } });
    const to = new Date(Date.now() + 60_000);

    // The rule: below 60 %, waiting for the human, or no percentage: nothing happens.
    assert.equal(shouldReplace({ contextPct: 45, waitsForHuman: false }), false);
    assert.equal(shouldReplace({ contextPct: 72, waitsForHuman: true }), false);
    assert.equal(shouldReplace({ waitsForHuman: false }), false);
    assert.equal(shouldReplace({ contextPct: 72, waitsForHuman: false }), true);

    const facts = handOverFacts(home, OLD, from, to);
    assert.deepEqual(facts.goals, ["The login button does nothing."]);
    assert.equal(facts.decisions.length, 1);
    assert.match(facts.decisions[0]!, /^Allowed Bash at /);
    assert.deepEqual(facts.openSteps, ["Fix login: Sign the release"]);
    assert.equal(facts.files.length, 1);
    assert.equal(path.basename(facts.files[0]!), "src-login.ts");

    const sitrep: Sitrep = { from: from.toISOString(), to: to.toISOString(), sessions: [], needsYou: [], agents: [], autoRuns: [], contacts: [], quota: { recorded: false, why: "none" } };
    const written = writeHandOver(home, handOverBrief({ sitrep, oldSession: OLD, ...facts }), to);
    const text = readFileSync(written, "utf8");
    assert.ok(text.startsWith("# Hand-over brief from ZenArch\n"));
    assert.ok(text.includes("> The login button does nothing."));
    assert.ok(!text.includes("Someone else's work") && !text.includes("theirs.ts") && !text.includes("Denied Write"), "only the old lead's facts");
    assert.ok(text.includes("- Fix login: Sign the release"));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
