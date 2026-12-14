import assert from "node:assert/strict";
import { test } from "node:test";

import { AGENTS_RECORD, foldAgents } from "../src/core/agents.ts";
import type { AgentRow } from "../src/core/agents.ts";
import type { JournalRecord } from "../src/core/journal.ts";

const row = (agent: string, state: AgentRow["state"]): AgentRow => ({ agent, name: agent, state, paused: false, ended: false, nativeStatus: state, openIssues: 0, liveRuns: 0 });
let n = 0;
const rec = (ts: string, data: unknown, source = "paperclip", type = AGENTS_RECORD): JournalRecord => ({ v: 1, id: `r${++n}`, ts, type, source, data });

test("keeps the latest snapshot per source and company", () => {
  const out = foldAgents([
    rec("2026-12-13T10:00:00.000Z", { company: "c1", agents: [row("a", "idle")], pendingApprovals: 0 }),
    rec("2026-12-13T10:01:00.000Z", { company: "c2", agents: [], pendingApprovals: 1 }),
    rec("2026-12-13T10:02:00.000Z", { company: "c1", agents: [row("a", "working")], pendingApprovals: 0 }),
    rec("2026-12-13T10:03:00.000Z", { company: "c1", agents: [row("x", "stuck")], pendingApprovals: 0 }, "other"),
  ]);
  assert.equal(out.length, 3);
  assert.deepEqual(out.map((c) => [c.source, c.company, c.seenAt]), [
    ["paperclip", "c1", "2026-12-13T10:02:00.000Z"],
    ["paperclip", "c2", "2026-12-13T10:01:00.000Z"],
    ["other", "c1", "2026-12-13T10:03:00.000Z"],
  ]);
  assert.equal(out[0]!.agents[0]!.state, "working");
});

test("an older record read later does not replace a newer one", () => {
  const out = foldAgents([
    rec("2026-12-13T10:05:00.000Z", { company: "c1", agents: [row("a", "working")], pendingApprovals: 0 }),
    rec("2026-12-13T10:00:00.000Z", { company: "c1", agents: [row("a", "idle")], pendingApprovals: 0 }),
  ]);
  assert.equal(out[0]!.agents[0]!.state, "working");
});

test("skips other record types and malformed data", () => {
  const out = foldAgents([
    rec("2026-12-13T10:00:00.000Z", { company: "c1", agents: [], pendingApprovals: 0 }, "paperclip", "paperclip.error"),
    rec("2026-12-13T10:00:00.000Z", null),
    rec("2026-12-13T10:00:00.000Z", { company: 1, agents: [], pendingApprovals: 0 }),
    rec("2026-12-13T10:00:00.000Z", { company: "c1", agents: {}, pendingApprovals: 0 }),
    rec("2026-12-13T10:00:00.000Z", { company: "c1", agents: [] }),
  ]);
  assert.deepEqual(out, []);
});

test("reportsTo survives the fold; a row without it stays without it", () => {
  const out = foldAgents([rec("2026-12-13T10:00:00.000Z", { company: "c1", agents: [{ ...row("a", "idle"), reportsTo: "boss" }, row("boss", "idle")], pendingApprovals: 0 })]);
  assert.equal(out[0]!.agents[0]!.reportsTo, "boss");
  assert.equal("reportsTo" in out[0]!.agents[1]!, false);
});
