import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { saveAutonomy } from "../src/core/autonomy-store.ts";
import { readMessages, writeLink } from "../src/core/chat.ts";
import { startDelegation } from "../src/core/delegations.ts";
import { stepAnswerText } from "../src/core/step-relay.ts";
import { createTask, readTasks } from "../src/core/tasks.ts";
import { handleAction } from "../src/mcp/protocol.ts";
import { makeTools } from "../src/mcp/tools.ts";
import { startServer } from "../src/server/http.ts";
import { tasksRoute } from "../src/server/tasks-route.ts";

const human = { kind: "human" } as const;
const S = "lead-1";
const at = new Date("2026-12-15T10:00:00Z");

test("the note is quoted and the lead is told to go on", () => {
  const text = stepAnswerText({ id: "t-0123abcd", status: "doing" }, { id: "s-0123abcd", state: "done", note: "Use main\nnot dev" });
  assert.equal(text, "ZenArch: the human answered step s-0123abcd of task t-0123abcd: done.\n\nTheir note:\n\n> Use main\n> not dev\n\nNo step is open now: go on with the task.");
  assert.match(stepAnswerText({ id: "t-0123abcd", status: "waiting" }, { id: "s-0123abcd", state: "declined", note: "No" }), /: can't do\.[\s\S]*The task is waiting\.$/);
});

test("M3-F with a lead: the lead asks, the human answers in the browser, the lead gets the note and the task goes on", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-relay-"));
  saveAutonomy(home, human, [{ kind: "call-mcp-tool", decision: "allow" }], at);
  writeLink(home, { sessionId: S, pid: process.pid, cwd: "/w", startedAt: at.toISOString() });
  const task = createTask(home, human, { title: "Fix the docs" }, { status: "ready" }, at);
  startDelegation(home, human, { task: task.id, lead: `session:${S}`, via: "channel" }, at);
  await handleAction({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "zenarch_ask_human", arguments: { task: task.id, question: "Which branch?" } } }, makeTools(home, "9.9.9", S));
  const step = readTasks(home).tasks[0]!.steps![0]!;
  const s = await startServer({ home, port: 0, token: "tok", routes: [tasksRoute(home)] });
  try {
    const status = await new Promise<number>((resolve, reject) => {
      const headers = { host: `127.0.0.1:${s.port}`, "x-zenarch-token": "tok", "content-type": "application/json", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin" };
      const req = request({ host: "127.0.0.1", port: s.port, path: "/api/tasks/step/answer", method: "POST", headers }, (res) => {
        res.resume();
        res.on("end", () => resolve(res.statusCode ?? 0));
      });
      req.on("error", reject);
      req.end(JSON.stringify({ id: task.id, step: step.id, answer: "done", note: "Use main" }));
    });
    assert.equal(status, 200);
  } finally {
    await s.close();
  }
  assert.equal(readTasks(home).tasks[0]?.status, "doing");
  const last = readMessages(home, S).at(-1)?.text ?? "";
  assert.match(last, new RegExp(`answered step ${step.id} of task ${task.id}: done\\.`));
  assert.match(last, /> Use main/);
  const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
  assert.match(audit, /"action":"step\.relay"/);
  assert.ok(!/"action":"step\.relay"[^\n]*Use main/.test(audit), "the note is not in the audit line");
});
