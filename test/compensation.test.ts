import assert from "node:assert/strict";
import { test } from "node:test";
import { compensationFor, nextCompensation } from "../src/core/compensation.ts";
import type { Operation, Step } from "../src/core/operations.ts";
import type { Receipt } from "../src/core/receipts.ts";

const A = "a".repeat(40);
const B = "b".repeat(40);
const C = "c".repeat(40);
const step = (extra: Partial<Step>): Step => ({ id: "s1", title: "Edit", action: { kind: "edit-project-files", target: "blog" }, compensation: { kind: "git" }, state: "done", ...extra });
const receipt = (proof: Receipt["proof"]): Receipt => ({ id: "r-00000001", action: "step", askedBy: { kind: "human" }, ran: { kind: "step", target: "blog" }, proof, effect: "", undo: "", at: "2026-12-15T10:00:00.000Z" });

test("a git step reverts from its checkpoint, restores files, or says none", () => {
  assert.deepEqual(compensationFor(step({ head: C }), receipt({ files: [], commands: [], diff: { from: A, to: B } })), { kind: "git", line: `git revert --no-edit ${C}..${B}` });
  assert.deepEqual(compensationFor(step({}), receipt({ files: [], commands: [], diff: { from: A, to: B } })), { kind: "git", line: `git revert --no-edit ${A}..${B}` });
  assert.deepEqual(compensationFor(step({}), receipt({ files: [{ path: "it's.md", exists: true }], commands: [] })), { kind: "git", line: "git restore -- 'it'\\''s.md'" });
  assert.deepEqual(compensationFor(step({}), receipt({ files: [], commands: [{ command: "ls", ok: true }] })), { kind: "none", effect: "no change recorded" });
  assert.deepEqual(compensationFor(step({})), { kind: "none", effect: "no receipt for this step" });
});

test("a given action is kept, and none says what cannot be undone", () => {
  assert.deepEqual(compensationFor(step({ compensation: { kind: "action", action: { kind: "git-push", target: "blog" } } })), { kind: "action", action: { kind: "git-push", target: "blog" } });
  assert.deepEqual(compensationFor(step({ compensation: { kind: "none", effect: "a message was sent" } })), { kind: "none", effect: "a message was sent" });
});

test("the next compensation goes in reverse order and waits for each answer", () => {
  const op = (steps: Step[], state: Operation["state"] = "compensating"): Operation => ({ id: "op-1", title: "x", state, steps, createdBy: { kind: "human" }, created: "t", updated: "t" });
  const s1 = step({ id: "s1" });
  const s2 = step({ id: "s2" });
  const s3 = step({ id: "s3", state: "failed" });
  assert.equal(nextCompensation(op([s1, s2, s3]))?.id, "s2");
  assert.equal(nextCompensation(op([s1, { ...s2, comp: "proposed" }, s3])), undefined, "one proposal at a time");
  assert.equal(nextCompensation(op([s1, { ...s2, comp: "declined" }, s3]))?.id, "s1");
  assert.equal(nextCompensation(op([{ ...s1, comp: "done" }, { ...s2, comp: "done" }, s3])), undefined);
  assert.equal(nextCompensation(op([s1, s2], "running")), undefined, "nothing before a failure");
});
