// Milestone M7-B (task P7-025): a weak result (no test run, or a file outside the task's folder) is sent
// back to its lead, even when the reviewer says pass, once the human turned the review gate on.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { readInboxFrom } from "../src/core/chat.ts";
import { startDelegation } from "../src/core/delegations.ts";
import { setLeadMark } from "../src/core/leads.ts";
import { writeReceipt } from "../src/core/receipts.ts";
import type { Proof } from "../src/core/receipts.ts";
import { assignReviewer } from "../src/core/review-step.ts";
import { setReview } from "../src/core/review.ts";
import { reviewTask } from "../src/core/send-back.ts";
import { createTask, moveTask, readTasks } from "../src/core/tasks.ts";

const human = { kind: "human" as const };

function reviewed(proof: Proof): { status: string; sentBack: string; inbox: string } {
  const home = mkdtempSync(path.join(tmpdir(), "zen-m7b-"));
  try {
    setReview(home, human, { on: true });
    const task = createTask(home, human, { title: "Fix the footer", project: "/w/site" }, { status: "doing" }).id;
    startDelegation(home, human, { task, lead: "session:doer", via: "channel" });
    moveTask(home, human, task, "review");
    writeReceipt(home, { task, action: "task.report", askedBy: { kind: "human" }, ran: { kind: "session", target: "session:doer" }, claim: { summary: "All tests pass" }, proof, effect: "edited", undo: "none" });
    setLeadMark(home, human, "session:rev", true);
    assignReviewer(home, human, task, "session:rev");
    const { sentBack } = reviewTask(home, { kind: "agent", id: "rev" }, { task, verdict: "pass", reasons: "looks fine" });
    return { status: readTasks(home).tasks.find((t) => t.id === task)!.status, sentBack, inbox: readInboxFrom(home, "doer", 0).messages.map((m) => m.text).join("\n") };
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

test("a weak result is sent back to its lead (milestone M7-B)", () => {
  const noTest = reviewed({ files: [{ path: "src/footer.css", exists: true }], commands: [{ command: "npm run lint", ok: true }] });
  assert.equal(noTest.sentBack, "sent", "the claim says tests pass, but no test run is recorded");
  assert.equal(noTest.status, "doing");
  assert.match(noTest.inbox, /test-ran: no test run recorded/);

  const outside = reviewed({ files: [{ path: "../other/secret.txt", exists: true }], commands: [{ command: "npm test", ok: true }] });
  assert.equal(outside.sentBack, "sent");
  assert.match(outside.inbox, /paths-in-folder: edited outside the folder: \.\.\/other\/secret\.txt/);

  const good = reviewed({ files: [{ path: "src/footer.css", exists: true }], commands: [{ command: "npm test", ok: true }] });
  assert.equal(good.sentBack, "none", "a result with a passing test inside the folder stays for the human to close");
  assert.equal(good.status, "review");
});
