import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { toSnapshot } from "../src/adapters/paperclip/normalize.ts";
import type { JournalRecord } from "../src/core/journal.ts";
import { buildSitrep, sitrepMarkdown } from "../src/core/sitrep.ts";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/paperclip/zen-2026-12-13.json", import.meta.url), "utf8"));
const ts = (s: number) => new Date(Date.parse("2026-12-13T10:00:00.000Z") + s * 1000).toISOString();
const hook = (type: string, s: number): JournalRecord => ({ v: 1, id: `h${s}`, ts: ts(s), type: `hook.${type}`, source: "claude-code", data: { session_id: "s1", cwd: "/w/ZenArch" } });
const snap = (s: number, agents: unknown, approvals: unknown = []): JournalRecord => ({
  v: 1, id: `a${s}`, ts: ts(s), type: "orchestrator.agents", source: "paperclip",
  data: toSnapshot(fixture.company, agents, fixture.issues, [{ id: "r1", status: "running", agentId: "agent-3" }], approvals),
});

test("the ZEN agents show up with their status next to the Claude Code sessions", () => {
  const busy = structuredClone(fixture.agents);
  busy.find((a: { name: string }) => a.name === "Lead").status = "running";
  busy.find((a: { name: string }) => a.name === "Builder").status = "error";
  busy.find((a: { name: string }) => a.name === "Builder").errorReason = "adapter exited";
  busy.find((a: { name: string }) => a.name === "Reviewer").status = "pending_approval";
  const records = [hook("session-start", 0), hook("user-prompt-submit", 5), snap(10, fixture.agents), snap(20, busy, [{ id: "p", status: "pending" }]), snap(99, fixture.agents)];
  const report = buildSitrep(records, { from: new Date(ts(0)), to: new Date(ts(30)) });
  assert.equal(report.sessions.length, 1);
  assert.equal(report.agents.length, 1);
  assert.equal(report.agents[0]!.seenAt, ts(20), "a snapshot after `to` is not used");
  const md = sitrepMarkdown(report);
  assert.match(md, /- ZenarCh: 1 approval waits for you/);
  assert.match(md, /- ZenarCh \/ Reviewer: waits for your approval/);
  assert.match(md, /## Sessions\n\n- s1 \(ZenArch\): working/);
  assert.match(md, /## Agent companies\n\n- ZenarCh \(paperclip, seen 2026-12-13T10:00:20.000Z\): 9 agents, 1 working, 1 stuck, 7 idle/);
  assert.match(md, /  - Lead: working, 1 live runs, 1 open issues/);
  assert.match(md, /  - Builder: stuck: adapter exited/);
});

test("no agent company section when no adapter wrote a snapshot", () => {
  const md = sitrepMarkdown(buildSitrep([hook("session-start", 0)], { from: new Date(ts(0)), to: new Date(ts(5)) }));
  assert.doesNotMatch(md, /Agent companies/);
});
