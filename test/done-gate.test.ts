import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { Source } from "../src/core/control.ts";
import { writeReceipt } from "../src/core/receipts.ts";
import { createTask, moveTask, NoEvidenceError, readTasks } from "../src/core/tasks.ts";

const HUMAN: Source = { kind: "human" };
const LEAD: Source = { kind: "agent", id: "lead-1" };
const tmp = (): string => mkdtempSync(path.join(tmpdir(), "zen-done-gate-"));
const audit = (home: string): string => readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
const receipt = (task: string, proof: unknown) => ({ task, action: "task.report", askedBy: HUMAN, ran: { kind: "session", target: "session:s1" }, claim: { summary: "done, all green" }, proof, effect: "", undo: "none" });

test("milestone M3-H: a lead's done with no proof is refused and audited; one file edit in the proof lets it through", () => {
  const home = tmp();
  try {
    const t = createTask(home, HUMAN, { title: "Fix the footer" }, { status: "review" });
    writeReceipt(home, receipt(t.id, { files: [], commands: [] }));
    assert.throws(() => moveTask(home, LEAD, t.id, "done"), NoEvidenceError, "a claim alone is not proof");
    assert.equal(readTasks(home).tasks[0]!.status, "review");
    assert.match(audit(home), /"action":"task\.done\.refused".*"actor":"agent:lead-1"|"actor":"agent:lead-1".*"action":"task\.done\.refused"/);

    writeReceipt(home, receipt(t.id, { files: [{ path: "footer.html", exists: true }], commands: [] }));
    const done = moveTask(home, LEAD, t.id, "done");
    assert.equal(done.status, "done");
    assert.equal(done.noEvidence, undefined);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a failed command alone is still a proof item, but a receipt of another task is not", () => {
  const home = tmp();
  try {
    const t = createTask(home, HUMAN, { title: "A" }, { status: "review" });
    const other = createTask(home, HUMAN, { title: "B" });
    writeReceipt(home, receipt(other.id, { files: [{ path: "x", exists: true }], commands: [] }));
    assert.throws(() => moveTask(home, { kind: "automation", id: "dispatcher" }, t.id, "done"), NoEvidenceError);
    writeReceipt(home, receipt(t.id, { files: [], commands: [{ command: "npm test", ok: false }] }));
    assert.equal(moveTask(home, LEAD, t.id, "done").status, "done");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the human may close without proof; the label stays for good (board answer Q8)", () => {
  const home = tmp();
  try {
    const t = createTask(home, HUMAN, { title: "Call the bank" }, { status: "doing" });
    const closed = moveTask(home, HUMAN, t.id, "done");
    assert.equal(closed.status, "done");
    assert.equal(closed.noEvidence, true);
    moveTask(home, HUMAN, t.id, "doing");
    writeReceipt(home, receipt(t.id, { files: [{ path: "a", exists: true }], commands: [] }));
    const again = moveTask(home, HUMAN, t.id, "done");
    assert.equal(again.noEvidence, true, "for good");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
