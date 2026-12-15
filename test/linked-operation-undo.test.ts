// Milestone M7-D (task P7-065): a linked operation with fake steps fails at its third step, and the done
// steps are undone in reverse order, each compensation run only after the human approves it.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { answerCompensation, proposeNext } from "../src/core/compensate.ts";
import { appendRecord } from "../src/core/control.ts";
import type { Source } from "../src/core/control.ts";
import { createOperation, OPERATION_LOG, readOperations } from "../src/core/operations.ts";

const human: Source = { kind: "human" };
const zen: Source = { kind: "automation", id: "zenarch" };
const lockA = path.resolve("/w/site/a.ts");
const lockB = path.resolve("/w/site/b.ts");
const step = (title: string, file: string) => ({ title, action: { kind: "lock.take", target: file }, compensation: { kind: "action", action: { kind: "lock.release", target: file } } });

test("a failed step is undone with fake steps, each compensation approved first (milestone M7-D)", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-m7d-"));
  try {
    const id = createOperation(home, human, { title: "Fake operation", steps: [step("Take A", lockA), step("Take B", lockB), { title: "Publish", action: { kind: "send-message", target: "chat" }, compensation: { kind: "none", effect: "nothing was sent" } }] });
    for (const [s, receipt] of [["s1", "r-0000000a"], ["s2", "r-0000000b"]] as const) {
      appendRecord(home, OPERATION_LOG, { source: zen, op: "op.step.start", id, data: { step: s } });
      appendRecord(home, OPERATION_LOG, { source: zen, op: "op.step.done", id, data: { step: s, receipt } });
    }
    appendRecord(home, OPERATION_LOG, { source: zen, op: "op.step.start", id, data: { step: "s3" } });
    appendRecord(home, OPERATION_LOG, { source: zen, op: "op.step.failed", id, data: { step: "s3", reason: "the fake chat refused" } });
    assert.equal(readOperations(home).operations[0]!.state, "compensating");

    const released: string[] = [];
    const handlers = { "lock.release": (_home: string, a: { target: string }) => released.push(a.target) };
    assert.equal(proposeNext(home, id)?.step, "s2", "the last done step first");
    assert.deepEqual(released, [], "nothing runs before the human approves");
    await answerCompensation(home, human, id, "approve", { handlers });
    assert.deepEqual(released, [lockB]);
    assert.equal(readOperations(home).operations[0]!.steps[0]!.comp, "proposed", "the next card waits for its own approval");
    const op = await answerCompensation(home, human, id, "approve", { handlers });
    assert.deepEqual(released, [lockB, lockA], "reverse order");
    assert.equal(op.state, "compensated");
    assert.deepEqual(op.steps.map((s) => s.comp ?? "-"), ["done", "done", "-"]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
