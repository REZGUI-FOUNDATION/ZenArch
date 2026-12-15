import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Journal } from "../src/core/journal.ts";
import { createTask } from "../src/core/tasks.ts";
import { agentsRoute, registerView } from "../src/server/agents-route.ts";
import { startServer } from "../src/server/http.ts";

function get(port: number, p: string, method = "GET"): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers: { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok" } }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: out }));
    });
    req.on("error", reject);
    req.end();
  });
}

test("the register view gives each agent its heartbeat and queue length, with no full path", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-agents-route-"));
  try {
    const journal = new Journal(home);
    journal.append("hook.session-start", { hook_event_name: "SessionStart", session_id: "s1", cwd: "/work/blog" }, { source: "claude-code" });
    const lead = { kind: "lead", agent: "session:s1" };
    const a = createTask(home, { kind: "human" }, { title: "one", assignee: lead }, { status: "ready" });
    createTask(home, { kind: "human" }, { title: "two", assignee: lead }, { status: "inbox" });
    assert.equal(a.status, "ready");

    const view = registerView(home);
    assert.equal(view.agents.length, 1);
    const row = view.agents[0]!;
    assert.equal(row.id, "session:s1");
    assert.equal(row.project, "blog");
    assert.equal(row.heartbeat, "live");
    assert.equal(row.queue, 1, "only the ready task counts");
    assert.doesNotMatch(JSON.stringify(view), /\/work/);

    assert.equal(registerView(home, new Date(Date.now() + 5 * 60_000)).agents[0]!.heartbeat, "quiet");

    const s = await startServer({ home, port: 0, token: "tok", routes: [agentsRoute(home)] });
    try {
      const got = await get(s.port, "/api/agents");
      assert.equal(got.status, 200);
      assert.equal((JSON.parse(got.body) as { agents: unknown[] }).agents.length, 1);
      assert.equal((await get(s.port, "/api/agents", "POST")).status, 405, "read only");
    } finally {
      await s.close();
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
