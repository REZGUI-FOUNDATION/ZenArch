import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Journal } from "../src/core/journal.ts";
import { createTask } from "../src/core/tasks.ts";
import { agentsRoute, doneSteps, orchestratorDone, registerView } from "../src/server/agents-route.ts";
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

test("the register view carries each row's reliability facts and the facts by role (P6-153)", async () => {
  const { AGENTS_RECORD } = await import("../src/core/agents.ts");
  const home = mkdtempSync(path.join(tmpdir(), "zen-agents-rel-"));
  try {
    const journal = new Journal(home);
    const row = (agent: string, role: string) => ({ agent, name: agent, role, state: "idle", paused: false, openIssues: 0, liveRuns: 0, nativeStatus: "idle", ended: false, lastHeartbeatAt: new Date().toISOString() });
    journal.append(AGENTS_RECORD, { source: "paperclip", company: "c1", companyName: "C1", agents: [row("a1", "Engineer"), row("a2", "engineer")], pendingApprovals: 0 }, { source: "paperclip" });
    const view = registerView(home);
    const a1 = view.agents.find((a) => a.id === "agent:c1/a1");
    assert.ok(a1, "the company agent is in the register");
    assert.equal(a1.role, "Engineer");
    assert.equal(a1.free, true);
    assert.deepEqual(a1.reliability, { finished: 0, verified: 0, claimedOnly: 0, sentBacks: 0, stops: 0, planSteps: 0, orchestratorDone: 0, scored: false });
    assert.equal(view.roles.length, 1, "Engineer and engineer are one role");
    assert.equal(view.roles[0]!.agents, 2);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the track record reads done plan steps with their proof, and the done issues of the latest company snapshot", () => {
  const proof = { files: [{ path: "a.ts", exists: true }], commands: [] };
  const receipt = (id: string, p: typeof proof) => ({ id, task: "t", action: "task.report", askedBy: { kind: "agent" as const }, ran: { kind: "k", target: "t" }, proof: p, effect: "", undo: "none", at: "2026-12-18T09:00:00.000Z" });
  const step = (id: string, state: string, extra: Record<string, unknown> = {}) => ({ id, title: id, action: { kind: "k", target: "t" }, compensation: { kind: "none" as const, effect: "" }, state, ...extra });
  const ops = [
    { id: "o1", title: "p", planned: true, state: "running", createdBy: { kind: "human" as const }, created: "x", updated: "x", steps: [step("s1", "done", { agent: "agent:co/a", task: "t1", receipt: "r1" }), step("s2", "done", { task: "t2", receipt: "r2" }), step("s3", "running", { agent: "agent:co/a" })] },
    { id: "o2", title: "by hand", state: "done", createdBy: { kind: "human" as const }, created: "x", updated: "x", steps: [step("s1", "done")] },
  ];
  assert.deepEqual(doneSteps(ops as never, [receipt("r1", proof), receipt("r2", { files: [], commands: [] })] as never), [{ agent: "agent:co/a", task: "t1", proof: true }, { task: "t2", proof: false }]);
  const companies = [{ source: "paperclip", seenAt: "x", company: "co", pendingApprovals: 0, agents: [{ agent: "a", doneIssues: 3 }, { agent: "b", doneIssues: 0 }, { agent: "c" }] }];
  assert.deepEqual([...orchestratorDone(companies as never)], [["agent:co/a", 3]]);
});
