import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { agentRow, pickAgents, toSnapshot } from "../src/adapters/paperclip/normalize.ts";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/paperclip/zen-2026-12-13.json", import.meta.url), "utf8"));

test("golden: the recorded ZEN company gives nine idle agents and the Lead's open issue", () => {
  const snap = toSnapshot(fixture.company, fixture.agents, fixture.issues, fixture.runs, fixture.approvals);
  assert.equal(snap.company, "company-1");
  assert.equal(snap.companyName, "ZenarCh");
  assert.equal(snap.agents.length, 9);
  assert.ok(snap.agents.every((a) => a.state === "idle" && a.nativeStatus === "idle" && !a.paused && !a.ended && a.liveRuns === 0));
  const lead = snap.agents.find((a) => a.name === "Lead");
  assert.equal(lead?.role, "ceo");
  assert.equal(lead?.openIssues, 1);
  assert.equal(lead?.reportsTo, undefined);
  assert.equal(snap.pendingApprovals, 0);
});

test("allow-list: configuration, paths and unknown fields never pass", () => {
  const [a] = pickAgents([{ id: "a", name: "A", status: "idle", adapterConfig: { cwd: "D:/x" }, instructionsFilePath: "C:/y", budgetMonthlyCents: 5, title: 7 }]);
  assert.deepEqual(a, { id: "a", name: "A", status: "idle" });
  assert.deepEqual(pickAgents([{ id: "b", status: "idle" }, null, "x", { id: "", name: "N", status: "idle" }]), []);
  assert.deepEqual(pickAgents({ not: "a list" }), []);
});

test("status words map to the three states and the flags", () => {
  const row = (status: string, errorReason?: string) => agentRow({ id: "a", name: "A", status, ...(errorReason && { errorReason }) }, 0, 0);
  assert.equal(row("running").state, "working");
  assert.equal(row("idle").state, "idle");
  assert.equal(row("active").state, "idle");
  const err = row("error", "x".repeat(300));
  assert.equal(err.state, "stuck");
  assert.equal(err.stuckReason, "error");
  assert.equal(err.error?.length, 100);
  assert.equal(row("paused").paused, true);
  assert.deepEqual(row("pending_approval").needsYou, { reason: "approval" });
  assert.equal(row("terminated").ended, true);
  const odd = row("hibernating");
  assert.equal(odd.state, "idle");
  assert.equal(odd.nativeStatus, "hibernating");
});

test("counts open issues, live runs and pending approvals", () => {
  const snap = toSnapshot(
    { id: "c" },
    [{ id: "a", name: "A", status: "running" }],
    [{ id: "i1", status: "todo", assigneeAgentId: "a" }, { id: "i2", status: "done", assigneeAgentId: "a" }, { id: "i3", status: "blocked", assigneeAgentId: "a" }, { id: "i4", status: "todo" }],
    [{ id: "r1", status: "running", agentId: "a" }, { id: "r2", status: "queued", agentId: "a" }, { id: "r3", status: "succeeded", agentId: "a" }],
    [{ id: "p1", status: "pending" }, { id: "p2", status: "approved" }, { id: "p3", status: "revision_requested" }],
  );
  assert.equal(snap.agents[0]!.openIssues, 2);
  assert.equal(snap.agents[0]!.liveRuns, 2);
  assert.equal(snap.pendingApprovals, 1);
  assert.equal(snap.companyName, undefined);
});

test("reportsTo passes the allow-list and lands in the row; a missing one stays absent", () => {
  const [a, b] = pickAgents([{ id: "a", name: "A", status: "idle", reportsTo: "boss" }, { id: "b", name: "B", status: "idle" }]);
  assert.equal(agentRow(a!, 0, 0).reportsTo, "boss");
  assert.equal("reportsTo" in agentRow(b!, 0, 0), false);
});

test("a secret in an agent's free text never reaches the snapshot", () => {
  const token = "ghp_" + "A".repeat(36);
  const snap = toSnapshot({ id: "c", name: `Co ${token}` }, [{ id: "a1", name: `Dev ${token}`, role: `role ${token}`, title: `t ${token}`, status: "error", errorReason: `failed with ${token}` }], [], [], []);
  const text = JSON.stringify(snap);
  assert.equal(text.includes(token), false);
  assert.match(text, /REDACTED:github-token/);
});

test("done issues count per agent only when they were read; their text never reaches the snapshot", () => {
  const agents = [{ id: "a", name: "A", status: "idle" }, { id: "b", name: "B", status: "idle" }];
  const done = [{ id: "d1", status: "done", assigneeAgentId: "a", title: "secret plan", description: "x" }, { id: "d2", status: "done", assigneeAgentId: "a" }, { id: "d3", status: "cancelled", assigneeAgentId: "b" }, { id: "d4", status: "done" }];
  const snap = toSnapshot({ id: "c" }, agents, [], [], [], done);
  assert.deepEqual(snap.agents.map((x) => x.doneIssues), [2, 0]);
  assert.equal(JSON.stringify(snap).includes("secret plan"), false);
  assert.equal("doneIssues" in toSnapshot({ id: "c" }, agents, [], [], []).agents[0]!, false, "not read: no count, never zero");
});
