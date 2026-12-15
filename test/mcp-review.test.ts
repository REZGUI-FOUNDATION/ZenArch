import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { saveAutonomy } from "../src/core/autonomy-store.ts";
import { startDelegation } from "../src/core/delegations.ts";
import { setLeadMark } from "../src/core/leads.ts";
import { readReceipts, writeReceipt } from "../src/core/receipts.ts";
import { assignReviewer } from "../src/core/review-step.ts";
import { createTask, moveTask, readTasks } from "../src/core/tasks.ts";
import { handleAction } from "../src/mcp/protocol.ts";
import { makeTools } from "../src/mcp/tools.ts";

// P7-028: `zenarch_review_task` sends the verdict through the policy engine as `task.review`; only the assigned reviewer counts.
type Reply = { result?: { isError?: boolean; content: { text: string }[] } };
const human = { kind: "human" as const };
const call = (args: object) => ({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "zenarch_review_task", arguments: args } });
const text = (r: unknown) => (r as Reply).result?.content[0]?.text ?? "";

function setup(): { home: string; task: string } {
  const home = mkdtempSync(path.join(tmpdir(), "zen-mcp-review-"));
  const task = createTask(home, human, { title: "Fix", project: "/w/app" }, { status: "doing" }).id;
  startDelegation(home, human, { task, lead: "session:doer", via: "channel" });
  moveTask(home, human, task, "review");
  writeReceipt(home, { task, action: "task.report", askedBy: { kind: "human" }, ran: { kind: "session", target: "session:doer" }, proof: { files: [{ path: "src/a.ts", exists: true }], commands: [{ command: "npm test", ok: true }] }, effect: "1 file", undo: "none" });
  setLeadMark(home, human, "session:rev", true);
  assignReviewer(home, human, task, "session:rev");
  return { home, task };
}

test("with no rule the reviewer's verdict asks first and writes nothing", async () => {
  const { home, task } = setup();
  try {
    assert.match(text(await handleAction(call({ task, verdict: "pass" }), makeTools(home, "9.9.9", "rev"))), /not run: ZenArch's policy asks the human first/);
    assert.equal(readReceipts(home).receipts.length, 1);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the assigned reviewer's fail goes into a receipt and sends the task back; another session is refused", async () => {
  const { home, task } = setup();
  try {
    saveAutonomy(home, human, [{ kind: "call-mcp-tool", decision: "allow" }]);
    assert.match(text(await handleAction(call({ task, verdict: "pass" }), makeTools(home, "9.9.9", "doer"))), /failed .*only the assigned reviewer/);
    assert.match(text(await handleAction(call({ task, verdict: "maybe" }), makeTools(home, "9.9.9", "rev"))), /refused \(params\): the verdict is pass or fail/);
    const ok = text(await handleAction(call({ task, verdict: "fail", reasons: "the footer overlaps" }), makeTools(home, "9.9.9", "rev")));
    assert.match(ok, new RegExp(`^Verdict kept in r-[0-9a-f]{8}; ${task} goes back to its lead\\.$`));
    assert.equal(readReceipts(home).receipts.at(-1)?.review?.verdict, "fail");
    assert.equal(readTasks(home).tasks[0]!.status, "doing");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
