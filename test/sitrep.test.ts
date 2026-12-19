import assert from "node:assert/strict";
import { describe, test } from "node:test";

import type { JournalRecord } from "../src/core/journal.ts";
import { needsYouList } from "../src/core/needs-you.ts";
import { buildSitrep, quotaCell, SITREP_DEFAULT_SPAN_MS, sitrepMarkdown, sitrepWindow } from "../src/core/sitrep.ts";
import type { SessionRow } from "../src/core/status.ts";

const T0 = Date.parse("2026-12-13T10:00:00.000Z");
const at = (s: number) => new Date(T0 + s * 1000);
let n = 0;
function rec(type: string, offsetS: number, data: Record<string, unknown> = {}, session = "s1"): JournalRecord {
  n++;
  return { v: 1, id: `id-${n}`, ts: at(offsetS).toISOString(), type, source: "claude-code", data: { session_id: session, cwd: "/work/proj", ...data } };
}
const edit = (offsetS: number, file: unknown, tool = "Edit", session = "s1") => rec("hook.post-tool-use", offsetS, { tool_name: tool, tool_input: file === undefined ? {} : { file_path: file } }, session);

describe("needsYouList", () => {
  const row = (session: string, since: string | undefined, ended = false): SessionRow => {
    const r: SessionRow = { session, state: "working", ended, firstTs: since ?? "", lastTs: since ?? "", lastEvent: "x", prompts: 0, toolCalls: 0, toolFailures: 0, project: "p" };
    if (since !== undefined) r.needsYou = { since, reason: "permission", tool: "Bash", message: "m" };
    return r;
  };
  test("keeps waiting, not ended rows, oldest first, with waiting time", () => {
    const list = needsYouList([row("b", at(20).toISOString()), row("a", at(10).toISOString()), row("c", undefined), row("d", at(5).toISOString(), true)], at(70));
    assert.deepEqual(list.map((i) => i.session), ["a", "b"]);
    assert.equal(list[0]!.waitingMs, 60_000);
    assert.deepEqual(list[0], { session: "a", project: "p", reason: "permission", tool: "Bash", message: "m", since: at(10).toISOString(), waitingMs: 60_000 });
  });
  test("a wait that starts after now is 0 ms", () => {
    assert.equal(needsYouList([row("a", at(10).toISOString())], at(0))[0]!.waitingMs, 0);
  });
});

describe("buildSitrep", () => {
  test("counts only records inside the window, bounds inclusive; state uses all records up to to", () => {
    const records = [
      rec("hook.user-prompt-submit", -10),
      rec("hook.user-prompt-submit", 0),
      rec("hook.post-tool-use", 5),
      rec("hook.post-tool-use-failure", 10),
      rec("hook.user-prompt-submit", 11),
      rec("hook.stop", 12),
    ];
    const s = buildSitrep(records, { from: at(0), to: at(10) });
    assert.equal(s.sessions.length, 1);
    const x = s.sessions[0]!;
    assert.deepEqual([x.prompts, x.toolCalls, x.toolFailures], [1, 2, 1]);
    assert.equal(x.state, "working");
    assert.equal(x.project, "proj");
    assert.equal(s.from, at(0).toISOString());
    assert.equal(s.to, at(10).toISOString());
  });
  test("filesChanged: base names of Edit, Write, NotebookEdit post-tool-use; deduplicated, sorted, max 10", () => {
    const records = [
      edit(1, "C:\\a\\b\\z.ts"),
      edit(2, "/x/y/a.ts", "Write"),
      edit(3, "/x/y/a.ts", "Write"),
      edit(4, "/x/n.ipynb", "NotebookEdit"),
      edit(5, "/x/ignored.ts", "Read"),
      edit(6, 42),
      edit(7, undefined),
      rec("hook.post-tool-use-failure", 8, { tool_name: "Edit", tool_input: { file_path: "/x/failed.ts" } }),
      rec("hook.pre-tool-use", 9, { tool_name: "Edit", tool_input: { file_path: "/x/pre.ts" } }),
    ];
    const x = buildSitrep(records, { from: at(0), to: at(20) }).sessions[0]!;
    assert.deepEqual(x.filesChanged, ["a.ts", "n.ipynb", "z.ts"]);
    const many = Array.from({ length: 14 }, (_, i) => edit(i, `/d/f${String(i).padStart(2, "0")}.ts`));
    assert.equal(buildSitrep(many, { from: at(0), to: at(20) }).sessions[0]!.filesChanged.length, 10);
  });
  test("files edited before the window are not listed", () => {
    assert.deepEqual(buildSitrep([edit(-5, "/x/old.ts"), rec("hook.pre-tool-use", 1)], { from: at(0), to: at(5) }).sessions[0]!.filesChanged, []);
  });
  test("blocker: API error; a silent session has no blocker and says unknown", () => {
    const records = [rec("hook.user-prompt-submit", 0, {}, "a"), rec("hook.stop-failure", 1, { error: "rate_limit" }, "a"), rec("hook.user-prompt-submit", 0, {}, "b")];
    const s = buildSitrep(records, { from: at(0), to: at(15 * 60 + 30) });
    const by = (id: string) => s.sessions.find((x) => x.session === id)!;
    assert.equal(by("a").blocker, "API error: rate_limit");
    assert.equal(by("b").blocker, undefined);
    assert.equal(by("b").silence, "unknown");
    assert.equal(by("a").state, "stuck");
    assert.match(sitrepMarkdown(s), /- b \(proj\): unknown \(no signal for 15 min, no end signal\)/);
    const later = buildSitrep(records, { from: at(0), to: at(4 * 3600) });
    assert.equal(later.sessions.find((x) => x.session === "b")!.silence, "probably-closed");
    assert.match(sitrepMarkdown(later), /probably closed/);
    assert.doesNotMatch(sitrepMarkdown(later), /stuck/);
  });
  test("API error without an error text is just API error; ended sessions have no blocker", () => {
    const s = buildSitrep([rec("hook.stop-failure", 1), rec("hook.stop-failure", 1, {}, "b"), rec("hook.session-end", 2, {}, "b")], { from: at(0), to: at(5) });
    assert.equal(s.sessions.find((x) => x.session === "s1")!.blocker, "API error");
    const b = s.sessions.find((x) => x.session === "b")!;
    assert.equal(b.ended, true);
    assert.equal(b.blocker, undefined);
  });
  test("ask and needsYou list: permission request waits, older first", () => {
    const records = [rec("hook.permission-request", 20, { tool_name: "Bash" }, "late"), rec("hook.permission-request", 10, { tool_name: "Edit" }, "early"), rec("hook.stop", 1, {}, "ok")];
    const s = buildSitrep(records, { from: at(0), to: at(80) });
    assert.deepEqual(s.needsYou.map((i) => i.session), ["early", "late"]);
    assert.equal(s.sessions.find((x) => x.session === "early")!.ask?.waitingMs, 70_000);
    assert.equal(s.sessions.find((x) => x.session === "ok")!.ask, undefined);
  });
  test("input records are not mutated and can be a one-shot iterable", () => {
    const records = [rec("hook.user-prompt-submit", 0)];
    const copy = JSON.stringify(records);
    buildSitrep(records[Symbol.iterator](), { from: at(0), to: at(1) });
    assert.equal(JSON.stringify(records), copy);
  });
  test("an empty journal gives an empty report", () => {
    const s = buildSitrep([], { from: at(0), to: at(1) });
    assert.deepEqual([s.sessions, s.needsYou], [[], []]);
  });
});

describe("quotaCell", () => {
  test("missing input is not recorded", () => {
    assert.deepEqual(quotaCell(undefined), { recorded: false, why: "no status line data yet" });
    assert.deepEqual(quotaCell({ ts: "x" }), { recorded: false, why: "no status line data yet" });
  });
  test("both windows", () => {
    const q = quotaCell({ ts: "2026-12-13T10:00:00.000Z", rate_limits: { five_hour: { used_percentage: 42, resets_at: 1_800_000_000 }, seven_day: { used_percentage: 7.5, resets_at: 1_800_100_000 } } });
    assert.deepEqual(q, { recorded: true, ts: "2026-12-13T10:00:00.000Z", fiveHourPct: 42, sevenDayPct: 7.5, fiveHourResetsAt: new Date(1_800_000_000_000).toISOString(), sevenDayResetsAt: new Date(1_800_100_000_000).toISOString() });
  });
  test("a missing window stays absent; no window at all is not recorded", () => {
    const q = quotaCell({ ts: "t", rate_limits: { five_hour: { used_percentage: 10 } } });
    assert.deepEqual(q, { recorded: true, ts: "t", fiveHourPct: 10 });
    assert.equal(quotaCell({ ts: "t", rate_limits: {} }).recorded, false);
  });
  test("a window whose reset time has passed shows no old percent, only its reset time (board 18/12/2026)", () => {
    // Read at 16:04, the 5-hour window reset at 16:10; three hours later there is no newer reading.
    const raw = { ts: "2026-12-18T16:04:00.000Z", rate_limits: { five_hour: { used_percentage: 62, resets_at: Date.parse("2026-12-18T16:10:00.000Z") / 1000 }, seven_day: { used_percentage: 47, resets_at: Date.parse("2026-12-22T09:00:00.000Z") / 1000 } } };
    const q = quotaCell(raw, new Date("2026-12-18T19:10:00.000Z"));
    assert.deepEqual(q, { recorded: true, ts: raw.ts, sevenDayPct: 47, fiveHourResetsAt: "2026-12-18T16:10:00.000Z", sevenDayResetsAt: "2026-12-22T09:00:00.000Z" });
    assert.equal((quotaCell(raw, new Date("2026-12-18T16:05:00.000Z")) as { fiveHourPct?: number }).fiveHourPct, 62, "before the reset the figure holds");
    const both = quotaCell(raw, new Date("2026-12-23T00:00:00.000Z"));
    assert.equal(both.recorded, true, "both windows past: still recorded, with their reset times");
    const md = sitrepMarkdown(buildSitrep([], { from: at(0), to: new Date("2026-12-18T19:10:00.000Z"), rateLimits: raw }));
    assert.match(md, /5-hour reset at 2026-12-18T16:10:00.000Z; no newer reading yet/);
    assert.doesNotMatch(md, /5-hour 62%/);
  });
  test("buildSitrep passes it through", () => {
    assert.equal(buildSitrep([], { from: at(0), to: at(1), rateLimits: { ts: "t", rate_limits: { seven_day: { used_percentage: 3 } } } }).quota.recorded, true);
  });
});

describe("sitrepMarkdown", () => {
  test("snapshot of a small case", () => {
    const records = [
      rec("hook.user-prompt-submit", 0, { model: "claude-opus-5-5" }, "a"),
      edit(5, "/p/src/core/x.ts", "Edit", "a"),
      rec("hook.post-tool-use-failure", 6, {}, "a"),
      rec("hook.permission-request", 30, { tool_name: "Bash" }, "a"),
      rec("hook.session-start", 0, {}, "idle1"),
      rec("hook.session-start", 0, {}, "idle2"),
      rec("hook.session-end", 3, {}, "gone"),
    ];
    const md = sitrepMarkdown(buildSitrep(records, { from: at(0), to: at(90) }));
    assert.equal(
      md,
      [
        "# Situation report 2026-12-13T10:00:00.000Z to 2026-12-13T10:01:30.000Z",
        "",
        "## Needs you",
        "",
        "- a (proj): permission for Bash, waiting 1 min since 2026-12-13T10:00:30.000Z",
        "",
        "## Sessions",
        "",
        "- a (proj, claude-opus-5-5): working, 1 prompts, 2 tool calls (1 failed), files: x.ts",
        "- 2 idle sessions",
        "",
        "Quota: not recorded (no status line data yet)",
        "",
      ].join("\n"),
    );
  });
  test("nothing needs you, no sessions, quota recorded", () => {
    const md = sitrepMarkdown(buildSitrep([], { from: at(0), to: at(1), rateLimits: { ts: "t", rate_limits: { five_hour: { used_percentage: 5 } } } }));
    assert.match(md, /Nothing needs you\./);
    assert.match(md, /No sessions\./);
    assert.match(md, /Quota: 5-hour 5%, recorded t/);
  });
});

describe("sitrepWindow", () => {
  const now = new Date("2026-12-13T12:00:00.000Z");
  test("starts at the previous report when it is inside the last 24 hours", () => {
    const last = new Date("2026-12-13T08:00:00.000Z");
    assert.deepEqual(sitrepWindow(now, last), { from: last, to: now });
  });
  test("falls back to 24 hours with no, old, future or invalid previous report", () => {
    const floor = new Date(now.getTime() - SITREP_DEFAULT_SPAN_MS);
    for (const last of [undefined, new Date("2026-12-01T00:00:00Z"), new Date("2026-12-14T00:00:00Z"), new Date("x")]) {
      assert.deepEqual(sitrepWindow(now, last), { from: floor, to: now });
    }
  });
});

describe("blocker for a failure streak", () => {
  test("reads repeated tool failures", () => {
    const fail = (n: number): JournalRecord => ({ v: 1, id: `f${n}`, ts: `2026-12-13T10:00:0${n}.000Z`, type: "hook.post-tool-use-failure", source: "claude-code", data: { session_id: "f" } });
    const s = buildSitrep([fail(1), fail(2), fail(3)], { from: new Date("2026-12-13T09:00:00Z"), to: new Date("2026-12-13T10:01:00Z") });
    assert.equal(s.sessions[0]?.blocker, "repeated tool failures");
  });
});

describe("full folder path (P1-092)", () => {
  test("only the report for the local UI carries the full path; the default report never does", () => {
    const records = [rec("hook.session-start", 0), rec("hook.user-prompt-submit", 1)];
    const plain = buildSitrep(records, { from: at(-10), to: at(60) });
    assert.equal(plain.sessions[0]!.project, "proj");
    assert.equal("path" in plain.sessions[0]!, false, "MCP tools, the CLI and the copied report get no path");
    assert.equal(JSON.stringify(plain).includes("/work/proj"), false);
    const local = buildSitrep(records, { from: at(-10), to: at(60), paths: true });
    assert.equal(local.sessions[0]!.path, "/work/proj");
  });
});
