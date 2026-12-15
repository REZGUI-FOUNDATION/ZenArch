import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { readDelegations, startDelegation } from "../src/core/delegations.ts";
import { setLeadMark } from "../src/core/leads.ts";
import { checkReceipt, readReceipts, writeReceipt } from "../src/core/receipts.ts";
import { assignReviewer, assignedReviewer, proposedReviewer, recordVerdict, reviewerRefusal } from "../src/core/review-step.ts";
import { setReview } from "../src/core/review.ts";
import { createTask } from "../src/core/tasks.ts";

const human = { kind: "human" as const };
const work = { action: "task.report", askedBy: { kind: "human" }, ran: { kind: "session", target: "session:doer" }, proof: { files: [{ path: "../x.ts", exists: true }], commands: [{ command: "npm test", ok: true }] }, effect: "1 file", undo: "none" };

function setup(): { home: string; root: string; child: string } {
  const home = mkdtempSync(path.join(tmpdir(), "zen-review-step-"));
  const root = createTask(home, human, { title: "Root", project: "/w/app" }, { status: "doing" }).id;
  const child = createTask(home, human, { title: "Child" }, { status: "doing" }).id;
  startDelegation(home, human, { task: root, lead: "session:lead", via: "channel" });
  startDelegation(home, human, { task: child, lead: "session:doer", via: "channel", parent: root });
  for (const s of ["session:lead", "session:doer", "session:other"]) setLeadMark(home, human, s, true);
  return { home, root, child };
}

test("any lead of the tree is refused as reviewer; another marked session or the human may review (pure)", () => {
  const { home, root, child } = setup();
  try {
    const all = readDelegations(home);
    assert.match(reviewerRefusal(all, root, "session:doer", true)!, /part of the work/, "a lead below");
    assert.match(reviewerRefusal(all, child, "session:lead", true)!, /part of the work/, "a lead above");
    assert.match(reviewerRefusal(all, root, "session:other", false)!, /may lead/);
    assert.match(reviewerRefusal(all, root, "agent:co/x", true)!, /session/);
    assert.equal(reviewerRefusal(all, root, "session:other", true), undefined);
    assert.equal(reviewerRefusal(all, root, "human", false), undefined);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("only the human assigns; ZenArch only proposes the project's default", () => {
  const { home, root } = setup();
  try {
    assert.throws(() => assignReviewer(home, { kind: "agent", id: "other" }, root, "session:other"), /only the human/);
    assert.throws(() => assignReviewer(home, human, root, "session:lead"), /part of the work/);
    assert.equal(assignedReviewer(home, root), undefined);
    setReview(home, human, { reviewers: { "/w/app": "session:other" } });
    assert.equal(proposedReviewer(home, "/w/app"), "session:other");
    assert.equal(assignedReviewer(home, root), undefined, "a proposal is not an assignment");
    assignReviewer(home, human, root, "session:other");
    assert.equal(assignedReviewer(home, root), "session:other");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the verdict of the assigned reviewer is kept in a new receipt with the checks; others are refused and audited", () => {
  const { home, root } = setup();
  try {
    writeReceipt(home, { ...work, task: root });
    assignReviewer(home, human, root, "session:other");
    assert.throws(() => recordVerdict(home, { kind: "agent", id: "doer" }, { task: root, verdict: "pass", reasons: "fine" }), /assigned reviewer/);
    assert.throws(() => recordVerdict(home, { kind: "agent", id: "other" }, { task: root, verdict: "maybe", reasons: "" }), /pass or fail/);
    const r = recordVerdict(home, { kind: "agent", id: "other" }, { task: root, verdict: "fail", reasons: "edited outside" });
    assert.equal(r.action, "task.review");
    assert.deepEqual(r.review!.checks.map((c) => `${c.id}:${c.result}`), ["test-ran:pass", "diff-exists:pass", "paths-in-folder:fail"]);
    assert.equal(r.review!.verdict, "fail");
    assert.equal(r.review!.by, "session:other");
    assert.equal(readReceipts(home).receipts.length, 2, "the work's receipt is never changed");
    const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
    assert.match(audit, /"action":"review.refused"/);
    assert.match(audit, /"action":"task.review"/);
    assert.doesNotMatch(audit, /edited outside/, "the reasons stay out of the audit log");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a receipt's review field is checked", () => {
  const base = { ...work, task: "t-0000abcd" };
  assert.equal("error" in checkReceipt({ ...base, review: { checks: [{ id: "test-ran", result: "pass", why: "ok" }], verdict: "pass", by: "human" } }), false);
  assert.match((checkReceipt({ ...base, review: { checks: [{ id: "vibes", result: "pass", why: "" }] } }) as { error: string }).error, /review/);
  assert.match((checkReceipt({ ...base, review: { checks: [], verdict: "maybe" } }) as { error: string }).error, /review/);
});
