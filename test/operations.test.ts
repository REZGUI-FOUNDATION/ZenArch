import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { appendRecord } from "../src/core/control.ts";
import type { ControlRecord, Source } from "../src/core/control.ts";
import { answerOperation, createOperation, foldOperations, OPERATION_LOG, readOperations } from "../src/core/operations.ts";

const human: Source = { kind: "human" };
const zen: Source = { kind: "automation", id: "zenarch" };
const plan = {
  title: "Ship the blog",
  steps: [
    { title: "Edit", action: { kind: "edit-project-files", target: "blog" }, compensation: { kind: "git" } },
    { title: "Push", action: { kind: "git-push", target: "blog" }, compensation: { kind: "action", action: { kind: "git-push", target: "blog (revert)" } } },
    { title: "Post", action: { kind: "send-message", target: "chat" }, compensation: { kind: "none", effect: "a message was sent" } },
  ],
};
let seq = 0;
const rec = (source: Source, op: string, data?: unknown, id = "op-00000001"): ControlRecord => ({ v: 1, seq: ++seq, ts: `2026-12-15T10:00:${String(seq).padStart(2, "0")}.000Z`, source, op, id, ...(data === undefined ? {} : { data }) });

test("steps run in order; a failed step asks for compensations in reverse order (pure)", () => {
  const head = "c".repeat(40);
  const log = [
    rec(human, "op.create", plan),
    rec(zen, "op.step.start", { step: "s1", head }),
    rec(zen, "op.step.done", { step: "s1", receipt: "r-00000001" }),
    rec(zen, "op.step.start", { step: "s2" }),
    rec(zen, "op.step.done", { step: "s2", receipt: "r-00000002" }),
    rec(zen, "op.step.start", { step: "s3" }),
    rec(zen, "op.step.failed", { step: "s3", reason: "the chat refused" }),
    rec(zen, "op.compensate.propose", { step: "s1" }),
    rec(zen, "op.compensate.propose", { step: "s2" }),
    rec(zen, "op.compensate.declined", { step: "s2" }),
    rec(zen, "op.compensate.propose", { step: "s1" }),
    rec(zen, "op.compensate.done", { step: "s1", receipt: "r-00000003" }),
  ];
  const { operations, problems } = foldOperations(log);
  assert.deepEqual(problems, [`seq ${log[7]!.seq}: out of order`], "step 1 cannot be proposed before step 2");
  const op = operations[0]!;
  assert.equal(op.state, "compensated");
  assert.deepEqual(op.steps.map((s) => [s.state, s.comp ?? "-"]), [["done", "done"], ["done", "declined"], ["failed", "-"]]);
  assert.equal(op.steps[0]!.head, head);
  assert.equal(op.steps[0]!.compReceipt, "r-00000003");
});

test("only ZenArch records steps, only the human accepts or stops, and nothing ends twice (pure)", () => {
  const lead: Source = { kind: "agent", id: "l1" };
  const log = [
    rec(lead, "op.create", plan),
    rec(zen, "op.step.start", { step: "s1" }),
    rec(lead, "op.accept"),
    rec(human, "op.accept"),
    rec(lead, "op.step.start", { step: "s1" }),
    rec(zen, "op.step.start", { step: "s2" }),
    rec(zen, "op.step.done", { step: "s1" }),
    rec(human, "op.stop"),
    rec(zen, "op.step.start", { step: "s1" }),
    rec({ kind: "device" }, "op.create", plan, "op-00000002"),
  ];
  const { operations, problems } = foldOperations(log);
  assert.equal(operations.length, 1);
  assert.equal(operations[0]!.state, "stopped");
  assert.equal(problems.length, 7);
  assert.match(problems.join("\n"), /out of order[\s\S]*only the human accepts[\s\S]*only ZenArch records steps[\s\S]*out of order[\s\S]*the step is not running[\s\S]*already ended[\s\S]*only the human or a lead/);
});

test("a compensation of kind none is never marked as run (pure)", () => {
  const one = { title: "Post", steps: [plan.steps[2]!, plan.steps[0]!] };
  const log = [rec(human, "op.create", one), rec(zen, "op.step.start", { step: "s1" }), rec(zen, "op.step.done", { step: "s1", receipt: "r-1" }), rec(zen, "op.step.start", { step: "s2" }), rec(zen, "op.step.failed", { step: "s2" }), rec(zen, "op.compensate.propose", { step: "s1" }), rec(zen, "op.compensate.done", { step: "s1", receipt: "r-2" })];
  const { operations, problems } = foldOperations(log);
  assert.deepEqual(problems, [`seq ${log[6]!.seq}: nothing ran for this step`]);
  assert.equal(operations[0]!.steps[0]!.comp, "proposed");
});

test("create, propose, accept and stop through the control log", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-ops-"));
  try {
    assert.throws(() => createOperation(home, zen, plan), /human or a lead/);
    assert.throws(() => createOperation(home, human, { title: "x", steps: [] }), /1 to 20 steps/);
    assert.throws(() => createOperation(home, human, { title: "x", steps: [{ title: "a", action: { kind: "k", target: "t" }, compensation: { kind: "magic" } }] }), /step 1 needs/);
    const id = createOperation(home, { kind: "agent", id: "l1" }, plan);
    assert.equal(readOperations(home).operations[0]!.state, "proposed");
    assert.throws(() => answerOperation(home, { kind: "agent", id: "l1" }, id, "accept"), /only the human/);
    assert.equal(answerOperation(home, human, id, "accept").state, "accepted");
    assert.throws(() => answerOperation(home, human, id, "accept"), /not a proposal/);
    appendRecord(home, OPERATION_LOG, { source: zen, op: "op.step.start", id, data: { step: "s1" } });
    assert.equal(answerOperation(home, human, id, "stop").state, "stopped");
    assert.deepEqual(readOperations(home).problems, []);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
