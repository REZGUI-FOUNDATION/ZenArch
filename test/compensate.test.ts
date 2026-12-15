import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { answerCompensation, proposeNext } from "../src/core/compensate.ts";
import { appendRecord } from "../src/core/control.ts";
import type { Source } from "../src/core/control.ts";
import { createOperation, OPERATION_LOG, readOperations } from "../src/core/operations.ts";
import { readReceipts } from "../src/core/receipts.ts";

const human: Source = { kind: "human" };
const zen: Source = { kind: "automation", id: "zenarch" };
const file = path.resolve("/w/blog/a.ts");
const plan = {
  title: "Ship the blog",
  steps: [
    { title: "Edit", action: { kind: "edit-project-files", target: "blog" }, compensation: { kind: "git" } },
    { title: "Post", action: { kind: "send-message", target: "chat" }, compensation: { kind: "none", effect: "a message was sent" } },
    { title: "Lock", action: { kind: "lock.take", target: file }, compensation: { kind: "action", action: { kind: "lock.release", target: file } } },
    { title: "Push", action: { kind: "git-push", target: "blog" }, compensation: { kind: "none", effect: "never reached" } },
  ],
};

function failedOperation(home: string): string {
  const id = createOperation(home, human, plan);
  for (const s of ["s1", "s2", "s3"]) {
    appendRecord(home, OPERATION_LOG, { source: zen, op: "op.step.start", id, data: { step: s } });
    appendRecord(home, OPERATION_LOG, { source: zen, op: "op.step.done", id, data: { step: s, receipt: `r-0000000${s[1]}` } });
  }
  appendRecord(home, OPERATION_LOG, { source: zen, op: "op.step.start", id, data: { step: "s4" } });
  appendRecord(home, OPERATION_LOG, { source: zen, op: "op.step.failed", id, data: { step: "s4", reason: "rejected" } });
  return id;
}

test("compensations are proposed in reverse order and run only after the human approves", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-compensate-"));
  try {
    const id = failedOperation(home);
    assert.deepEqual(proposeNext(home, id), { step: "s3", planned: { kind: "action", action: { kind: "lock.release", target: file } } });
    assert.equal(proposeNext(home, id), undefined, "one card at a time");
    let ran = 0;
    const handlers = { "lock.release": () => { ran++; throw new Error("the lock is gone"); } };
    await assert.rejects(answerCompensation(home, { kind: "agent", id: "lead" }, id, "approve", { handlers }), /only the human/);
    await assert.rejects(answerCompensation(home, human, id, "approve", { handlers }), /did not run: the lock is gone/);
    assert.equal(readOperations(home).operations[0]!.steps[2]!.comp, "proposed", "a failed run keeps the card open");
    let op = await answerCompensation(home, human, id, "approve", { handlers: { "lock.release": () => { ran++; return "released"; } } });
    assert.equal(ran, 2);
    assert.equal(op.steps[2]!.comp, "done");
    assert.equal(readReceipts(home).receipts.find((r) => r.id === op.steps[2]!.compReceipt)?.action, "op.compensate");
    assert.equal(op.steps[1]!.comp, "proposed", "the step before comes next");
    await assert.rejects(answerCompensation(home, human, id, "approve"), /cannot be undone/);
    op = await answerCompensation(home, human, id, "handled");
    assert.equal(op.steps[0]!.comp, "proposed");
    await assert.rejects(answerCompensation(home, human, id, "approve"), /runs no shell line/);
    op = await answerCompensation(home, human, id, "handled");
    assert.equal(op.state, "compensated");
    await assert.rejects(answerCompensation(home, human, id, "decline"), /no compensation waits/);
    const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
    assert.equal(audit.match(/"action":"op.compensate.propose"/g)?.length, 3);
    assert.equal(audit.match(/"action":"op.compensate.answer"/g)?.length, 4);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a declined action compensation never runs", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-compensate-"));
  try {
    const id = failedOperation(home);
    proposeNext(home, id);
    let ran = 0;
    await assert.rejects(answerCompensation(home, human, id, "handled", { handlers: { "lock.release": () => ran++ } }), /approve or decline/);
    const op = await answerCompensation(home, human, id, "decline", { handlers: { "lock.release": () => ran++ } });
    assert.equal(ran, 0);
    assert.equal(op.steps[2]!.comp, "declined");
    assert.equal(op.steps[1]!.comp, "proposed");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
