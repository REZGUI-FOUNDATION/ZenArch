import assert from "node:assert/strict";
import { test } from "node:test";
import type { CompanyAgents } from "../src/core/agents.ts";
import { buildRegister, heartbeat, queueFor } from "../src/core/register.ts";
import type { Task } from "../src/core/tasks.ts";
import type { SessionRow } from "../src/core/status.ts";

const session = (id: string, lastTs: string, extra: Partial<SessionRow> = {}): SessionRow => ({
  session: id, state: "working", ended: false, firstTs: lastTs, lastTs, lastEvent: "PostToolUse", prompts: 1, toolCalls: 1, toolFailures: 0, ...extra,
});
const company = (agents: { agent: string; name: string; lastHeartbeatAt?: string; ended?: boolean }[]): CompanyAgents => ({
  company: "c1", companyName: "Demo Company", source: "paperclip", seenAt: "2026-12-15T10:00:00Z", pendingApprovals: 0,
  agents: agents.map((a) => ({ state: "idle", paused: false, nativeStatus: "idle", openIssues: 0, liveRuns: 0, ended: false, ...a })),
});

test("the register merges sessions and company agents into one list, with only the fields they gave", () => {
  const rows = buildRegister(
    [session("abcdef123456", "2026-12-15T10:00:00Z", { project: "blog" }), session("99999999zz", "2026-12-15T09:00:00Z", { ended: true })],
    [company([{ agent: "a1", name: "blog", lastHeartbeatAt: "2026-12-15T10:01:00Z" }, { agent: "a2", name: "CEO" }])],
  );
  assert.deepEqual(rows, [
    { id: "session:abcdef123456", kind: "session", tool: "claude-code", name: "blog", project: "blog", lastSignal: "2026-12-15T10:00:00Z", ended: false },
    { id: "session:99999999zz", kind: "session", tool: "claude-code", name: "99999999", lastSignal: "2026-12-15T09:00:00Z", ended: true },
    { id: "agent:c1/a1", kind: "company-agent", tool: "paperclip", name: "blog", container: "Demo Company", lastSignal: "2026-12-15T10:01:00Z", ended: false },
    { id: "agent:c1/a2", kind: "company-agent", tool: "paperclip", name: "CEO", container: "Demo Company", ended: false },
  ], "a session and a company agent with the same name stay two rows");
});

test("an agent appears live, goes quiet, then unknown, and comes back with a new signal (milestone M3-B)", () => {
  const start = Date.parse("2026-12-15T10:00:00Z");
  const at = (min: number): Date => new Date(start + min * 60_000);
  let row = { lastSignal: at(0).toISOString(), ended: false };
  assert.equal(heartbeat(row, at(0)), "live", "appears with its first signal");
  assert.equal(heartbeat(row, at(2)), "live");
  assert.equal(heartbeat(row, at(3)), "quiet", "no signal for 3 minutes");
  assert.equal(heartbeat(row, at(15)), "quiet");
  assert.equal(heartbeat(row, at(16)), "unknown", "silence is not an end");
  row = { lastSignal: at(40).toISOString(), ended: false };
  assert.equal(heartbeat(row, at(40)), "live", "comes back");
  assert.equal(heartbeat({ ...row, ended: true }, at(40)), "gone", "only an end signal makes a session gone");
  assert.equal(heartbeat({ ended: false }, at(0)), "unknown", "no signal yet");
  assert.equal(heartbeat({ lastSignal: "not a time", ended: false }, at(0)), "unknown");
  assert.equal(heartbeat({ lastSignal: "not a time", ended: true }, at(0)), "gone");
  assert.equal(heartbeat({ lastSignal: at(1).toISOString(), ended: false }, at(0)), "live", "a little clock skew");
});

test("the queue of an agent is its ready tasks, oldest first", () => {
  const task = (id: string, created: string, extra: Partial<Task> = {}): Task => ({
    id, title: id, goal: "", status: "ready", archived: false, created, updated: created, createdBy: { kind: "human" }, assignee: { kind: "lead", agent: "session:s1" }, ...extra,
  });
  const tasks = [
    task("t-3", "2026-12-15T10:03:00Z"),
    task("t-1", "2026-12-15T10:01:00Z"),
    task("t-2", "2026-12-15T10:02:00Z", { status: "doing" }),
    task("t-4", "2026-12-15T10:00:00Z", { archived: true }),
    task("t-5", "2026-12-15T10:00:00Z", { assignee: { kind: "lead", agent: "session:s2" } }),
    task("t-6", "2026-12-15T10:00:00Z", { assignee: { kind: "human" } }),
  ];
  assert.deepEqual(queueFor(tasks, "session:s1").map((t) => t.id), ["t-1", "t-3"]);
  assert.deepEqual(queueFor(tasks, "session:s2").map((t) => t.id), ["t-5"]);
  assert.deepEqual(queueFor(tasks, "session:none"), []);
});
