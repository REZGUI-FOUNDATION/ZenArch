import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { saveAutonomy } from "../src/core/autonomy-store.ts";
import { startDelegation } from "../src/core/delegations.ts";
import { openHumanSteps } from "../src/core/steps.ts";
import { createTask, readTasks } from "../src/core/tasks.ts";
import { handleAction } from "../src/mcp/protocol.ts";
import { makeTools } from "../src/mcp/tools.ts";

const human = { kind: "human" } as const;
const S = "lead-1";
const at = new Date("2026-12-15T10:00:00Z");
type Reply = { result?: { isError?: boolean; content: { text: string }[] } };
const call = (args: object) => ({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "zenarch_ask_human", arguments: args } });

function setup() {
  const home = mkdtempSync(path.join(tmpdir(), "zen-ask-"));
  saveAutonomy(home, human, [{ kind: "call-mcp-tool", decision: "allow" }], at);
  const task = createTask(home, human, { title: "Fix the docs" }, { status: "ready" }, at);
  startDelegation(home, human, { task: task.id, lead: `session:${S}`, via: "channel" }, at);
  return { home, task };
}

test("the assigned lead's question becomes a human step: the task waits and Needs you lists it", async () => {
  const { home, task } = setup();
  const r = (await handleAction(call({ task: task.id, question: "Which branch should I use?" }), makeTools(home, "9.9.9", S))) as Reply;
  assert.match(r.result?.content[0]?.text ?? "", /^Asked: t-[0-9a-f]{8} waits for the human/);
  const t = readTasks(home).tasks[0]!;
  assert.equal(t.status, "waiting");
  const items = openHumanSteps([t], at);
  assert.deepEqual(items.map((i) => [i.text, i.asked]), [["Which branch should I use?", { kind: "agent", id: S }]]);
});

test("another session may not ask about the task", async () => {
  const { home, task } = setup();
  const r = (await handleAction(call({ task: task.id, question: "Hello?" }), makeTools(home, "9.9.9", "intruder"))) as Reply;
  assert.equal(r.result?.isError, true);
  assert.match(r.result?.content[0]?.text ?? "", /only the session this task was handed to may ask about it/);
  assert.equal(readTasks(home).tasks[0]?.steps, undefined);
});
