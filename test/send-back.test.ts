import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { readInboxFrom } from "../src/core/chat.ts";
import { startDelegation } from "../src/core/delegations.ts";
import { setLeadMark } from "../src/core/leads.ts";
import { writeReceipt } from "../src/core/receipts.ts";
import { assignReviewer } from "../src/core/review-step.ts";
import { setReview } from "../src/core/review.ts";
import { failures, MAX_SEND_BACKS, reviewTask } from "../src/core/send-back.ts";
import { createTask, moveTask, readTasks } from "../src/core/tasks.ts";

const human = { kind: "human" as const };
const reviewer = { kind: "agent" as const, id: "rev" };
const work = { action: "task.report", askedBy: { kind: "human" }, ran: { kind: "session", target: "session:doer" }, proof: { files: [{ path: "src/a.ts", exists: true }], commands: [] }, effect: "1 file", undo: "none" };

function setup(): { home: string; task: string } {
  const home = mkdtempSync(path.join(tmpdir(), "zen-send-back-"));
  const task = createTask(home, human, { title: "Fix", project: "/w/app" }, { status: "doing" }).id;
  startDelegation(home, human, { task, lead: "session:doer", via: "channel" });
  moveTask(home, human, task, "review");
  writeReceipt(home, { ...work, task });
  setLeadMark(home, human, "session:rev", true);
  assignReviewer(home, human, task, "session:rev");
  return { home, task };
}
const status = (home: string, id: string) => readTasks(home).tasks.find((t) => t.id === id)!.status;
const audit = (home: string) => readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");

test("a fail verdict sends the task back to its lead with the reasons; the audit keeps no reasons", () => {
  const { home, task } = setup();
  try {
    const out = reviewTask(home, reviewer, { task, verdict: "fail", reasons: "the footer still overlaps" });
    assert.equal(out.sentBack, "sent");
    assert.equal(status(home, task), "doing");
    const inbox = readInboxFrom(home, "doer", 0).messages.map((m) => m.text).join("\n");
    assert.match(inbox, new RegExp(`task ${task} back`));
    assert.match(inbox, /footer still overlaps/);
    assert.match(audit(home), /"action":"review.sent-back"/);
    assert.doesNotMatch(audit(home), /footer/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("failed checks send back only while the gate is on; a pass with the gate off stays in review", () => {
  const { home, task } = setup();
  try {
    assert.equal(reviewTask(home, reviewer, { task, verdict: "pass", reasons: "" }).sentBack, "none", "no test ran, but the gate is off");
    assert.equal(status(home, task), "review");
    setReview(home, human, { on: true });
    assert.equal(reviewTask(home, reviewer, { task, verdict: "pass", reasons: "" }).sentBack, "sent");
    assert.match(readInboxFrom(home, "doer", 0).messages[0]!.text, /test-ran: no test run recorded/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test(`after ${MAX_SEND_BACKS} send-backs the task stays in review for the human`, () => {
  const { home, task } = setup();
  try {
    for (let i = 0; i < MAX_SEND_BACKS; i++) {
      assert.equal(reviewTask(home, reviewer, { task, verdict: "fail", reasons: "no" }).sentBack, "sent");
      moveTask(home, human, task, "review");
    }
    assert.equal(reviewTask(home, reviewer, { task, verdict: "fail", reasons: "no" }).sentBack, "held");
    assert.equal(status(home, task), "review");
    assert.match(audit(home), /"action":"review.sent-back.held"/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("failures lists failed checks only while the gate is on, then the verdict (pure)", () => {
  const review = { checks: [{ id: "test-ran" as const, result: "fail" as const, why: "x" }, { id: "diff-exists" as const, result: "pass" as const, why: "y" }], verdict: "fail" as const };
  assert.deepEqual(failures({ review }, true), ["test-ran", "verdict"]);
  assert.deepEqual(failures({ review }, false), ["verdict"]);
  assert.deepEqual(failures({}, true), []);
});
