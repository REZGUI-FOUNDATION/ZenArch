import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { startDelegation } from "../src/core/delegations.ts";
import { setLeadMark } from "../src/core/leads.ts";
import { writeReceipt } from "../src/core/receipts.ts";
import { assignReviewer, recordVerdict } from "../src/core/review-step.ts";
import { setReview } from "../src/core/review.ts";
import { createTask, moveTask } from "../src/core/tasks.ts";

const human = { kind: "human" as const };
const lead = { kind: "agent" as const, id: "doer" };
const at = (minutes: number): Date => new Date(Date.now() + minutes * 60_000);
const proof = { files: [{ path: "src/a.ts", exists: true }], commands: [{ command: "npm test", ok: true }] };

function setup(on: boolean): { home: string; task: string } {
  const home = mkdtempSync(path.join(tmpdir(), "zen-review-gate-"));
  if (on) setReview(home, human, { on: true });
  const task = createTask(home, human, { title: "Fix", project: "/w/app" }, { status: "doing" }).id;
  startDelegation(home, human, { task, lead: "session:doer", via: "channel" });
  writeReceipt(home, { task, action: "task.report", askedBy: { kind: "human" }, ran: { kind: "session", target: "session:doer" }, proof, effect: "1 file", undo: "none" }, at(0));
  setLeadMark(home, human, "session:rev", true);
  assignReviewer(home, human, task, "session:rev");
  return { home, task };
}

test("gate off: done works as in phase 3", () => {
  const { home, task } = setup(false);
  try {
    assert.equal(moveTask(home, lead, task, "done").status, "done");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("gate on: a non-human done waits for a reviewer pass newer than the work; the human may still close", () => {
  const { home, task } = setup(true);
  try {
    assert.throws(() => moveTask(home, lead, task, "done", at(0.5)), /review gate holds this task: no reviewer pass/);
    recordVerdict(home, { kind: "agent", id: "rev" }, { task, verdict: "fail", reasons: "no" }, at(1));
    assert.throws(() => moveTask(home, lead, task, "done", at(1.5)), /no reviewer pass/);
    recordVerdict(home, { kind: "agent", id: "rev" }, { task, verdict: "pass", reasons: "ok" }, at(2));
    assert.equal(moveTask(home, lead, task, "done", at(3)).status, "done");
    const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
    assert.equal(audit.match(/"action":"task.done.refused".*?"reason":"review"/g)?.length, 2);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("gate on: a failed check holds even after a pass; a newer report needs a new review", () => {
  const { home, task } = setup(true);
  try {
    recordVerdict(home, { kind: "agent", id: "rev" }, { task, verdict: "pass", reasons: "ok" }, at(1));
    writeReceipt(home, { task, action: "task.report", askedBy: { kind: "human" }, ran: { kind: "session", target: "session:doer" }, proof: { files: [{ path: "../x", exists: true }], commands: [] }, effect: "1 file", undo: "none" }, at(2));
    assert.throws(() => moveTask(home, lead, task, "done", at(3)), /a check failed: test-ran, paths-in-folder/);
    assert.equal(moveTask(home, human, task, "done", at(4)).status, "done", "the human may still close it");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
