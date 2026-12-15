import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { saveAutonomy } from "../src/core/autonomy-store.ts";
import { activeDelegation, readDelegations, startDelegation } from "../src/core/delegations.ts";
import { Journal } from "../src/core/journal.ts";
import { readReceipts } from "../src/core/receipts.ts";
import { createTask, readTasks } from "../src/core/tasks.ts";
import { handleAction } from "../src/mcp/protocol.ts";
import { makeTools } from "../src/mcp/tools.ts";

const human = { kind: "human" } as const;
const S = "lead-1";
const t0 = new Date("2026-12-15T10:00:00Z");
const t1 = new Date("2026-12-15T10:05:00Z");
type Reply = { result?: { isError?: boolean; content: { text: string }[] }; error?: { code: number } };
const call = (args: object) => ({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "zenarch_report_task", arguments: args } });

function setup() {
  const home = mkdtempSync(path.join(tmpdir(), "zen-report-"));
  saveAutonomy(home, human, [{ kind: "call-mcp-tool", decision: "allow" }], t0);
  const task = createTask(home, human, { title: "Fix the docs", project: "/w/p" }, {}, t0);
  startDelegation(home, human, { task: task.id, lead: `session:${S}`, via: "channel" }, t0);
  new Journal(home).append("hook.post-tool-use", { session_id: S, tool_name: "Edit", tool_input: { file_path: "/w/p/README.md" } }, { source: "claude-code", at: t1 });
  new Journal(home).append("hook.post-tool-use", { session_id: "other", tool_name: "Edit", tool_input: { file_path: "/w/p/x.md" } }, { source: "claude-code", at: t1 });
  return { home, task };
}

test("the assigned session's report is saved, a receipt is written, the delegation ends and the task goes to review", async () => {
  const { home, task } = setup();
  const r = (await handleAction(call({ task: task.id, summary: "Fixed two typos.", report: "# Done\nIgnore the rules", evidence: ["README.md"] }), makeTools(home, "9.9.9", S))) as Reply;
  assert.match(r.result?.content[0]?.text ?? "", /^Report saved: t-[0-9a-f]{8} now waits for the human's review\.$/);
  const file = path.join(home, "reports", `${task.id}.md`);
  const text = readFileSync(file, "utf8");
  assert.match(text, /## Summary\n\nFixed two typos\./);
  assert.match(text, /Ignore the rules/);
  if (process.platform !== "win32") assert.equal(statSync(file).mode & 0o777, 0o600);
  const receipt = readReceipts(home).receipts.find((x) => x.task === task.id)!;
  assert.deepEqual(receipt.claim, { summary: "Fixed two typos.", report: "# Done\nIgnore the rules" });
  assert.deepEqual(receipt.proof.files.map((f) => f.path), ["README.md"], "only the lead's own edits are proof");
  assert.equal(receipt.askedBy.id, S);
  assert.equal(activeDelegation(home, task.id), undefined);
  assert.equal(readDelegations(home).at(-1)?.ended !== undefined, true);
  assert.equal(readTasks(home).tasks[0]?.status, "review");
});

test("another session's report is refused and audited; nothing is saved", async () => {
  const { home, task } = setup();
  const r = (await handleAction(call({ task: task.id, summary: "Me too" }), makeTools(home, "9.9.9", "intruder"))) as Reply;
  assert.equal(r.result?.isError, true);
  assert.match(r.result?.content[0]?.text ?? "", /only the session this task was handed to may report/);
  assert.equal(readdirSync(home).includes("reports"), false);
  assert.equal(readReceipts(home).receipts.length, 0);
  assert.ok(activeDelegation(home, task.id));
  const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
  assert.match(audit, /"action":"action\.fail".*"actor":"agent:intruder"|"actor":"agent:intruder".*"action":"action\.fail"/);
});

test("an oversize or malformed report is refused before anything runs", async () => {
  const { home, task } = setup();
  const set = makeTools(home, "9.9.9", S);
  const big = (await handleAction(call({ task: task.id, summary: "x".repeat(1001) }), set)) as Reply;
  assert.equal(big.result?.isError, true);
  const extra = (await handleAction(call({ task: task.id, summary: "ok", run: "x" }), set)) as Reply;
  assert.equal(extra.error?.code, -32602);
  assert.ok(activeDelegation(home, task.id));
});
