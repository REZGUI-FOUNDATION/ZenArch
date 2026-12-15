import assert from "node:assert/strict";
import { test } from "node:test";
import type { Sitrep } from "../ui/src/lib/api.ts";
import { fold, toRows } from "../ui/src/lib/rows.ts";

const base = { prompts: 0, toolCalls: 0, toolFailures: 0, filesChanged: [] };
const agent = { nativeStatus: "idle", openIssues: 0, liveRuns: 0, paused: false, ended: false };
const report: Sitrep = {
  from: "2026-12-13T00:00:00.000Z", to: "2026-12-13T10:00:00.000Z", needsYou: [], autoRuns: [], contacts: [], quota: { recorded: false, why: "t" },
  sessions: [
    { ...base, session: "aaaaaaaa-1", project: "zen", state: "idle", ended: false },
    { ...base, session: "bbbbbbbb-2", state: "stuck", ended: false, blocker: "silent for 12 min" },
    { ...base, session: "cccccccc-3", project: "old", state: "working", ended: true },
    { ...base, session: "dddddddd-4", project: "ask", state: "idle", ended: false, ask: { session: "dddddddd-4", reason: "permission", since: "2026-12-13T09:00:00.000Z", waitingMs: 1 } },
  ],
  agents: [{ company: "c1", companyName: "Lab", source: "paperclip", seenAt: "2026-12-13T09:59:00.000Z", pendingApprovals: 0, agents: [
    { ...agent, agent: "a1", name: "Builder", state: "working", reportsTo: "a3" },
    { ...agent, agent: "a2", name: "Gone", state: "idle", ended: true },
    { ...agent, agent: "a3", name: "Lead", state: "idle", paused: true },
  ] }],
};

test("rows: needs you first, then stuck, working, idle; ended rows are left out", () => {
  const rows = toRows(report);
  assert.deepEqual(rows.map((r) => [r.name, r.kind]), [["ask", "needs"], ["bbbbbbbb", "stuck"], ["Builder", "working"], ["Lead", "idle"], ["zen", "idle"]]);
  assert.equal(rows[1]?.blocker, "silent for 12 min");
  assert.equal(rows[2]?.where, "Lab");
  assert.equal(rows[3]?.paused, true);
});

test("many idle rows fold into one line; a few stay", () => {
  const rows = toRows(report);
  assert.equal(fold(rows).idle.length, 0);
  const folded = fold(rows, 1);
  assert.deepEqual(folded.shown.map((r) => r.kind), ["needs", "stuck", "working"]);
  assert.equal(folded.idle.length, 2);
});

test("rows: each row names its tool, the sessions tool or the agent adapter's source", () => {
  const rows = toRows(report);
  assert.deepEqual(rows.filter((r) => r.session !== undefined).map((r) => r.tool), ["session", "session", "session"]);
  assert.equal(rows.find((r) => r.name === "Builder")?.tool, "agents:paperclip");
  assert.equal(rows.find((r) => r.name === "Builder")?.container, "c1", "the company id splits the hub");
});

test("rows: an agent keeps who it reports to as the parent row key; a top agent and sessions have none", () => {
  const rows = toRows(report);
  assert.equal(rows.find((r) => r.name === "Builder")?.reportsTo, "a:paperclip:c1:a3");
  assert.equal(rows.find((r) => r.name === "Lead")?.reportsTo, undefined);
  assert.ok(rows.filter((r) => r.tool === "session").every((r) => !("reportsTo" in r)));
});
