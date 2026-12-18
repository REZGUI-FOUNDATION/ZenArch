import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Journal } from "../src/core/journal.ts";
import { buildSitrep, sitrepMarkdown } from "../src/core/sitrep.ts";
import type { JournalRecord } from "../src/core/journal.ts";
import { registerView } from "../src/server/agents-route.ts";
import type { Sitrep } from "../ui/src/lib/api.ts";
import { overall } from "../ui/src/lib/glow.ts";
import { layout } from "../ui/src/lib/map.ts";
import type { RegisterRow } from "../ui/src/lib/register.ts";
import { toRows } from "../ui/src/lib/rows.ts";
import { tally, unknownCount } from "../ui/src/lib/tiles.ts";

const base = { prompts: 0, toolCalls: 0, toolFailures: 0, filesChanged: [] };
const report = (sessions: Sitrep["sessions"]): Sitrep => ({
  from: "2026-12-18T00:00:00.000Z", to: "2026-12-18T10:00:00.000Z", needsYou: [], autoRuns: [], contacts: [], quota: { recorded: false, why: "t" }, sessions, agents: [],
});
const reg = (rows: Partial<RegisterRow>[]): Map<string, RegisterRow> => new Map(rows.map((r) => [r.id!, { kind: "session", heartbeat: "live", queue: 0, mayLead: false, ended: false, ...r } as RegisterRow]));

test("register and status say one word: working then silent is unknown, waiting for a prompt is quiet, 3 h is probably closed, gone only after SessionEnd", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-unknown-"));
  try {
    const journal = new Journal(home);
    journal.append("hook.session-start", { hook_event_name: "SessionStart", session_id: "quiet1", cwd: "/w/a" }, { source: "claude-code" });
    journal.append("hook.session-start", { hook_event_name: "SessionStart", session_id: "ended1", cwd: "/w/b" }, { source: "claude-code" });
    journal.append("hook.session-end", { hook_event_name: "SessionEnd", session_id: "ended1", cwd: "/w/b" }, { source: "claude-code" });
    journal.append("hook.user-prompt-submit", { hook_event_name: "UserPromptSubmit", session_id: "busy1", cwd: "/w/c" }, { source: "claude-code" });
    const later = new Date(Date.now() + 30 * 60_000);
    const by = new Map(registerView(home, later).agents.map((r) => [r.id, r.heartbeat]));
    assert.equal(by.get("session:quiet1"), "quiet", "30 minutes waiting for the first prompt: known");
    assert.equal(by.get("session:busy1"), "unknown", "30 minutes of silence while working, no end signal");
    assert.equal(by.get("session:ended1"), "gone", "an end signal");
    const after = new Map(registerView(home, new Date(Date.now() + 4 * 3_600_000)).agents.map((r) => [r.id, r.heartbeat]));
    assert.equal(after.get("session:quiet1"), "probably-closed");
    assert.equal(after.get("session:busy1"), "probably-closed");
    assert.equal(after.get("session:ended1"), "gone");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("an unknown row is never counted as working: tiles, the glow and the map", () => {
  const rep = report([
    { ...base, session: "aaaaaaaa-1", project: "zen", state: "working", ended: false },
    { ...base, session: "bbbbbbbb-2", project: "blog", state: "working", ended: false },
  ]);
  const rows = toRows(rep, reg([{ id: "session:aaaaaaaa-1", heartbeat: "unknown", lastSignal: "2026-12-18T09:00:00.000Z" }, { id: "session:bbbbbbbb-2", heartbeat: "live" }]));
  assert.equal(rows.find((r) => r.name === "zen")!.unknown, true);
  assert.equal(rows.find((r) => r.name === "blog")!.unknown, undefined);
  assert.deepEqual(tally(rows).working, { sessions: 1, agents: 0 });
  assert.equal(unknownCount(rows), 1);
  const quota = { recorded: false, why: "t" } as const;
  assert.equal(overall(rows.filter((r) => r.name === "zen"), quota, 0), "idle", "an unknown row does not make the glow green");
  const m = layout(rows);
  const node = m.nodes.find((n) => n.key === "s:aaaaaaaa-1")!;
  assert.equal(node.unknown, true, "the map draws it dashed");
  assert.equal(node.kind, "idle", "and not as working");
  assert.equal(m.nodes.find((n) => n.key === "s:bbbbbbbb-2")!.kind, "working");
});

test("a row that waits for you is not marked unknown, and an agent with no signal time keeps its state", () => {
  const rep = report([{ ...base, session: "cccccccc-3", project: "ask", state: "idle", ended: false, ask: { session: "cccccccc-3", reason: "permission", since: "2026-12-18T05:00:00.000Z", waitingMs: 1 } }]);
  assert.equal(toRows(rep, reg([{ id: "session:cccccccc-3", heartbeat: "unknown", lastSignal: "2026-12-18T05:00:00.000Z" }]))[0]!.unknown, undefined);
  const rep2 = report([{ ...base, session: "dddddddd-4", project: "x", state: "idle", ended: false }]);
  assert.equal(toRows(rep2, reg([{ id: "session:dddddddd-4", heartbeat: "unknown" }]))[0]!.unknown, undefined, "no signal time: not drawn as unknown");
});

test("the report text counts an agent that went silent as unknown, not as working", () => {
  const ts = (s: number) => new Date(Date.parse("2026-12-18T10:00:00.000Z") + s * 1000).toISOString();
  const agent = (id: string, last: string | undefined) => ({ agent: id, name: id, state: "working", paused: false, nativeStatus: "running", openIssues: 0, liveRuns: 1, ended: false, ...(last === undefined ? {} : { lastHeartbeatAt: last }) });
  const rec: JournalRecord = { v: 1, id: "o1", ts: ts(1), type: "orchestrator.agents", source: "paperclip", data: { company: "c1", companyName: "Lab", pendingApprovals: 0, agents: [agent("fresh", ts(0)), agent("silent", "2026-12-18T09:00:00.000Z"), agent("untimed", undefined)] } };
  const md = sitrepMarkdown(buildSitrep([rec], { from: new Date(ts(0)), to: new Date(ts(60)) }));
  assert.match(md, /3 agents, 2 working, 0 stuck, 0 idle, 1 unknown/);
});
