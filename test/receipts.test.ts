import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { appendRecord } from "../src/core/control.ts";
import { checkReceipt, hasProof, readReceipts, writeReceipt } from "../src/core/receipts.ts";

const base = {
  task: "t-0000abcd",
  action: "task.report",
  askedBy: { kind: "human" },
  ran: { kind: "session", target: "session:s1" },
  claim: { summary: "All tests pass, I changed a.ts and b.ts", report: "# Report\n- did it" },
  proof: { files: [{ path: "src/a.ts", exists: true }], commands: [{ command: "npm test", ok: false }] },
  effect: "1 file edited",
  undo: "git restore src/a.ts",
};

test("a receipt keeps the claim and the proof apart, and reads back from the log", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-receipts-"));
  try {
    const r = writeReceipt(home, base);
    assert.match(r.id, /^r-[0-9a-f]{8}$/);
    const read = readReceipts(home);
    assert.equal(read.problems.length, 0);
    assert.deepEqual(read.receipts, [r]);
    const got = read.receipts[0]!;
    assert.equal(got.claim!.summary, base.claim.summary, "the claim is kept as given");
    assert.deepEqual(got.proof.files.map((f) => f.path), ["src/a.ts"], "b.ts is only claimed, never in the proof");
    assert.equal(got.proof.commands[0]!.ok, false, "a failed command stays failed");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("hasProof needs a file, a command or a diff", () => {
  assert.equal(hasProof({ files: [], commands: [] }), false);
  assert.equal(hasProof({ files: [], commands: [{ command: "npm test", ok: true }] }), true);
  assert.equal(hasProof({ files: [], commands: [], diff: { from: "a".repeat(40), to: "b".repeat(40) } }), true);
});

test("bad receipts are refused, and bad log lines are problems", () => {
  assert.match((checkReceipt({ ...base, proof: { files: [{ path: "x" }], commands: [] } }) as { error: string }).error, /proof/);
  assert.match((checkReceipt({ ...base, proof: { files: [], commands: [], diff: { from: "HEAD", to: "x" } } }) as { error: string }).error, /proof/);
  assert.match((checkReceipt({ ...base, claim: { summary: "x".repeat(1001) } }) as { error: string }).error, /claim/);
  assert.match((checkReceipt({ ...base, askedBy: { kind: "god" } }) as { error: string }).error, /source/);
  assert.match((checkReceipt({ ...base, task: "../x" }) as { error: string }).error, /task id/);
  const extra = checkReceipt({ ...base, askedBy: { kind: "agent", id: "a1", sneaky: true } });
  assert.deepEqual("error" in extra ? undefined : extra.askedBy, { kind: "agent", id: "a1" }, "only kind and id are kept");
  const home = mkdtempSync(path.join(tmpdir(), "zen-receipts-"));
  try {
    appendRecord(home, "receipts", { source: { kind: "agent", id: "a1" }, op: "receipt.write", id: "r-1", data: { action: "x" } });
    appendRecord(home, "receipts", { source: { kind: "agent" }, op: "receipt.erase", id: "r-1" });
    appendRecord(home, "receipts", { source: { kind: "agent", id: "a1" }, op: "receipt.write", id: "r-2", data: base });
    const read = readReceipts(home);
    assert.equal(read.receipts.length, 0);
    assert.equal(read.problems.length, 3);
    assert.match(read.problems.join(), /only ZenArch writes receipts/, "a well-formed receipt from a lead is not a receipt");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
