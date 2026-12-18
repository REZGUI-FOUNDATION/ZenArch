// Acceptance (task P5-042, milestone M5-G, design docs/design/P5-007-acceptance-suite.md): a multi-step task
// with a fake agent, no real model. The human creates a task on the board through the server; a fake agent
// session reports three tool steps through the real hook sensor and moves its task; the board and the
// situation report follow, and every change keeps who made it.
import assert from "node:assert/strict";
import { Agent, request } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { readRecords } from "../src/core/control.ts";
import { moveTask, TASK_LOG } from "../src/core/tasks.ts";
import { startServer } from "../src/server/http.ts";
import { tasksRoute } from "../src/server/tasks-route.ts";
import { buildEvent, record } from "../src/sensors/observe.mjs";

// One connection for each request, closed after its answer: the test never reuses a pooled keep-alive socket, so the
// server closing at the end of the test (or its idle timeout) cannot reset a socket that a later request picks up (P6-159).
const own = new Agent({ keepAlive: false });
type Res = { status: number; body: Record<string, unknown> };
function call(port: number, method: string, p: string, body?: unknown): Promise<Res> {
  const headers: Record<string, string> = { connection: "close", host: `127.0.0.1:${port}`, "x-zenarch-token": "tok" };
  if (body !== undefined) Object.assign(headers, { origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" });
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers, agent: own }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: JSON.parse(out || "{}") as Record<string, unknown> }));
    });
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

describe("acceptance: a multi-step task with a fake agent (P5-042)", () => {
  it("the board and the report follow the agent's steps; every change keeps its source", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-accept-steps-"));
    const s = await startServer({ home, port: 0, token: "tok", routes: [tasksRoute(home)] });
    const agent = { kind: "agent" as const, id: "builder" };
    const hook = (event: string, extra: Record<string, unknown> = {}) =>
      record(home, buildEvent(JSON.stringify({ hook_event_name: event, session_id: "builder-1", cwd: "/work/site", ...extra }), false));
    try {
      const made = await call(s.port, "POST", "/api/tasks", { title: "Add a footer", goal: "Three steps", assignee: { kind: "lead", agent: "builder" } });
      assert.equal(made.status, 200);
      const id = (made.body as { task: { id: string } }).task.id;
      hook("SessionStart");
      hook("UserPromptSubmit", { prompt: "do the task" });
      moveTask(home, agent, id, "doing");
      for (const file of ["footer.html", "footer.css", "index.html"]) {
        hook("PreToolUse", { tool_name: "Edit", tool_input: { file_path: `/work/site/${file}` } });
        hook("PostToolUse", { tool_name: "Edit", tool_input: { file_path: `/work/site/${file}` }, tool_response: {} });
      }
      const mid = (await call(s.port, "GET", "/api/sitrep")).body as { sessions: { session: string; state: string; toolCalls: number }[] };
      assert.equal(mid.sessions.find((x) => x.session === "builder-1")?.state, "working");
      hook("Stop");
      moveTask(home, agent, id, "review");
      const report = (await call(s.port, "GET", "/api/sitrep")).body as { sessions: { session: string; state: string; toolCalls: number; prompts: number; filesChanged: string[] }[] };
      const row = report.sessions.find((x) => x.session === "builder-1")!;
      assert.deepEqual([row.state, row.prompts, row.toolCalls, row.filesChanged], ["idle", 1, 3, ["footer.css", "footer.html", "index.html"]]);
      const board = (await call(s.port, "GET", "/api/tasks")).body as { tasks: { id: string; status: string }[] };
      assert.equal(board.tasks.find((t) => t.id === id)?.status, "review");
      const sources = readRecords(home, TASK_LOG).records.map((r) => `${r.op}:${r.source.kind}`);
      assert.deepEqual(sources, ["task.create:human", "task.move:agent", "task.move:agent"]);
    } finally {
      await s.close();
    }
  });
});
