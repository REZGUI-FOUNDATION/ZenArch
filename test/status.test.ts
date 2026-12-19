import assert from "node:assert/strict";
import { describe, test } from "node:test";

import type { JournalRecord } from "../src/core/journal.ts";
import { DEFAULT_STATUS_OPTIONS, foldStatus, PROBABLY_CLOSED_MS } from "../src/core/status.ts";

const T0 = Date.parse("2026-12-13T10:00:00.000Z");
let counter = 0;
function rec(type: string, data: Record<string, unknown> = {}, offsetS = 0, session = "s1", source = "claude-code"): JournalRecord {
  counter++;
  return { v: 1, id: `id-${counter}`, ts: new Date(T0 + offsetS * 1000).toISOString(), type, source, data: { session_id: session, ...data } };
}
const NOW = new Date(T0 + 60_000);
function one(records: JournalRecord[], options = {}) {
  const rows = foldStatus(records, NOW, options);
  assert.equal(rows.length, 1);
  return rows[0]!;
}

describe("status map", () => {
  test("session-start is idle and clears needs-you", () => {
    const row = one([rec("hook.permission-request", { tool_name: "Bash" }), rec("hook.session-start", {}, 1)]);
    assert.equal(row.state, "idle");
    assert.equal(row.needsYou, undefined);
    assert.equal(row.ended, false);
  });
  test("user-prompt-submit is working and counts prompts", () => {
    const row = one([rec("hook.user-prompt-submit"), rec("hook.user-prompt-submit", {}, 1)]);
    assert.equal(row.state, "working");
    assert.equal(row.prompts, 2);
  });
  test("pre-tool-use is working and not counted", () => {
    const row = one([rec("hook.pre-tool-use")]);
    assert.equal(row.state, "working");
    assert.equal(row.toolCalls, 0);
  });
  test("post-tool-use counts and clears needs-you", () => {
    const row = one([rec("hook.permission-request", { tool_name: "Bash" }), rec("hook.post-tool-use", {}, 1)]);
    assert.equal(row.toolCalls, 1);
    assert.equal(row.needsYou, undefined);
    assert.equal(row.state, "working");
  });
  test("post-tool-use-failure counts a call and a failure", () => {
    const row = one([rec("hook.post-tool-use-failure")]);
    assert.equal(row.toolCalls, 1);
    assert.equal(row.toolFailures, 1);
    assert.equal(row.state, "working");
  });
  test("a subagent-stop after stop keeps the session idle (background subagent)", () => {
    const row = one([rec("hook.user-prompt-submit"), rec("hook.stop", {}, 1), rec("hook.subagent-stop", {}, 2)]);
    assert.equal(row.state, "idle");
    assert.equal(row.lastEvent, "hook.subagent-stop");
  });
  for (const type of ["hook.subagent-start", "hook.pre-compact"]) {
    test(`${type} is working`, () => {
      assert.equal(one([rec("hook.session-start"), rec(type, {}, 1)]).state, "working");
    });
  }
  test("permission-request keeps the state and sets needs-you with the tool", () => {
    const row = one([rec("hook.user-prompt-submit"), rec("hook.permission-request", { tool_name: "Bash" }, 5)]);
    assert.equal(row.state, "working");
    assert.deepEqual(row.needsYou, { since: new Date(T0 + 5000).toISOString(), reason: "permission", tool: "Bash" });
  });
  test("a repeated needs-you of the same reason keeps the older since", () => {
    const row = one([rec("hook.permission-request", { tool_name: "Bash" }, 1), rec("hook.permission-request", { tool_name: "Edit" }, 9)]);
    assert.equal(row.needsYou?.since, new Date(T0 + 1000).toISOString());
    assert.equal(row.needsYou?.tool, "Edit");
  });
  test("permission-denied only updates lastEvent", () => {
    const row = one([rec("hook.session-start"), rec("hook.permission-denied", { hook_event_name: "PermissionDenied" }, 1)]);
    assert.equal(row.state, "idle");
    assert.equal(row.needsYou, undefined);
    assert.equal(row.lastEvent, "PermissionDenied");
  });
  test("notification types map to reasons", () => {
    const cases: Array<[string, string]> = [
      ["permission_prompt", "permission"],
      ["elicitation_dialog", "elicitation"],
      ["elicitation_url_dialog", "elicitation"],
      ["agent_needs_input", "input"],
    ];
    for (const [kind, reason] of cases) {
      const row = one([rec("hook.notification", { notification_type: kind, message: "m".repeat(300) })]);
      assert.equal(row.needsYou?.reason, reason);
      assert.equal(row.needsYou?.message?.length, 200);
    }
  });
  test("other notification types change nothing but lastEvent", () => {
    const row = one([rec("hook.notification", { notification_type: "auth_success", hook_event_name: "Notification" })]);
    assert.equal(row.needsYou, undefined);
    assert.equal(row.lastEvent, "Notification");
  });
  test("idle_prompt needs you by default (board, #47) and not when the option is off", () => {
    const records = [rec("hook.stop"), rec("hook.notification", { notification_type: "idle_prompt" }, 1)];
    assert.equal(one(records).needsYou?.reason, "idle-prompt");
    assert.equal(one(records, { idlePromptNeedsYou: false }).needsYou, undefined);
  });
  test("three tool failures in a row make the session stuck", () => {
    const fail = (s: number) => rec("hook.post-tool-use-failure", {}, s);
    assert.equal(one([fail(1), fail(2)]).state, "working");
    const row = one([fail(1), fail(2), fail(3), rec("hook.pre-tool-use", {}, 4)]);
    assert.equal(row.state, "stuck");
    assert.equal(row.stuckReason, "failures");
    assert.equal(row.toolFailures, 3);
  });
  test("a success, a prompt or a stop breaks the failure streak", () => {
    const fail = (s: number) => rec("hook.post-tool-use-failure", {}, s);
    for (const reset of ["hook.post-tool-use", "hook.user-prompt-submit", "hook.stop"]) {
      assert.equal(one([fail(1), fail(2), rec(reset, {}, 3), fail(4)]).state, "working", reset);
      assert.notEqual(one([fail(1), fail(2), fail(3), rec(reset, {}, 4)]).state, "stuck", reset);
    }
    assert.equal(one([fail(1), fail(2), fail(3)], { failureStreak: 4 }).state, "working");
  });
  test("stop is idle, clears needs-you and stuck", () => {
    const row = one([rec("hook.stop-failure", { error: "x" }), rec("hook.permission-request"), rec("hook.stop", {}, 2)]);
    assert.equal(row.state, "idle");
    assert.equal(row.needsYou, undefined);
    assert.equal(row.stuckReason, undefined);
    assert.equal(row.error, undefined);
  });
  test("stop-failure is stuck with the error cut to 100 chars", () => {
    const row = one([rec("hook.permission-request"), rec("hook.stop-failure", { error: "e".repeat(300) }, 1)]);
    assert.equal(row.state, "stuck");
    assert.equal(row.stuckReason, "error");
    assert.equal(row.error?.length, 100);
    assert.equal(row.needsYou, undefined);
  });
  test("session-end ends the row, and session-start revives it", () => {
    const ended = one([rec("hook.user-prompt-submit"), rec("hook.session-end", {}, 1)]);
    assert.equal(ended.ended, true);
    assert.equal(ended.state, "idle");
    assert.equal(one([rec("hook.session-end"), rec("hook.session-start", {}, 1)]).ended, false);
  });
  test("unknown hook types only update lastTs and lastEvent", () => {
    const row = one([rec("hook.user-prompt-submit"), rec("hook.config-change", {}, 3)]);
    assert.equal(row.state, "working");
    assert.equal(row.lastEvent, "hook.config-change");
    assert.equal(row.lastTs, new Date(T0 + 3000).toISOString());
  });
  test("model and project come from the data", () => {
    const a = one([rec("hook.session-start", { model: "opus", cwd: "C:\\a\\b\\proj" })]);
    assert.equal(a.model, "opus");
    assert.equal(a.project, "proj");
    const b = one([rec("hook.session-start", { model: { display_name: "Opus X", id: "i" }, cwd: "/a/b/proj/" })]);
    assert.equal(b.model, "Opus X");
    assert.equal(b.project, "proj");
    assert.equal(one([rec("hook.session-start", { model: { id: "i" } })]).model, "i");
    assert.equal(/[\\/]/.test(a.project ?? ""), false);
    assert.equal(/[\\/]/.test(b.project ?? ""), false);
  });
});

describe("status staleness, order and purity", () => {
  const stale = DEFAULT_STATUS_OPTIONS.staleMs;
  test("working just under staleMs stays working, just over is unknown (not stuck), after 3 h probably closed", () => {
    const records = [rec("hook.user-prompt-submit")];
    const under = foldStatus(records, new Date(T0 + stale), {})[0]!;
    assert.equal(under.state, "working");
    assert.equal(under.silence, undefined);
    const over = foldStatus(records, new Date(T0 + stale + 1), {})[0]!;
    assert.equal(over.state, "idle");
    assert.equal(over.silence, "unknown");
    assert.equal(over.stuckReason, undefined);
    const closed = foldStatus(records, new Date(T0 + PROBABLY_CLOSED_MS + 1), {})[0]!;
    assert.equal(closed.silence, "probably-closed");
  });
  test("a real block stays stuck through silence until 3 h; an idle session is known until 3 h", () => {
    const fails = [rec("hook.post-tool-use-failure"), rec("hook.post-tool-use-failure", {}, 1), rec("hook.post-tool-use-failure", {}, 2)];
    const stuck = foldStatus(fails, new Date(T0 + 2 * stale))[0]!;
    assert.equal(stuck.state, "stuck");
    assert.equal(stuck.silence, undefined);
    assert.equal(foldStatus(fails, new Date(T0 + PROBABLY_CLOSED_MS + 5000))[0]!.silence, "probably-closed");
    const idle = foldStatus([rec("hook.stop")], new Date(T0 + 2 * 3_600_000))[0]!;
    assert.equal(idle.silence, undefined, "a stopped session waits for a prompt: known");
    assert.equal(foldStatus([rec("hook.stop")], new Date(T0 + PROBABLY_CLOSED_MS + 1))[0]!.silence, "probably-closed");
    const waiting = foldStatus([rec("hook.permission-request", { tool_name: "Bash" })], new Date(T0 + 5 * PROBABLY_CLOSED_MS))[0]!;
    assert.equal(waiting.silence, undefined, "a session waiting for the human is never silent");
  });
  test("a session waiting for the human never goes stale", () => {
    const records = [rec("hook.pre-tool-use"), rec("hook.permission-request", { tool_name: "Bash" }, 1)];
    const row = foldStatus(records, new Date(T0 + 10 * stale))[0]!;
    assert.equal(row.state, "working");
    assert.equal(row.needsYou?.reason, "permission");
  });
  test("a session keeps the project of its start folder after a cd; its transcript folder confirms a start seen late", () => {
    const moved = foldStatus([rec("hook.user-prompt-submit", { cwd: "D:\\r\\knowledge" }), rec("hook.post-tool-use", { cwd: "D:\\r\\20_WEBSITE" }, 1)], NOW)[0]!;
    assert.deepEqual([moved.project, moved.cwd], ["knowledge", "D:\\r\\knowledge"]);
    // The window starts after the cd: the first event is in 20_WEBSITE, a later one in the folder the transcript names.
    const tp = "C:\\Users\\u\\.claude\\projects\\D--r-knowledge\\s1.jsonl";
    const late = foldStatus([rec("hook.post-tool-use", { cwd: "D:\\r\\20_WEBSITE", transcript_path: tp }), rec("hook.post-tool-use", { cwd: "D:\\r\\knowledge", transcript_path: tp }, 1), rec("hook.post-tool-use", { cwd: "D:\\r\\20_WEBSITE", transcript_path: tp }, 2)], NOW)[0]!;
    assert.equal(late.project, "knowledge");
  });
  test("idle rows never go stale", () => {
    assert.equal(foldStatus([rec("hook.stop")], new Date(T0 + 10 * stale))[0]!.state, "idle");
  });
  test("ignores foreign, non-hook and session-less records", () => {
    const rows = foldStatus(
      [
        rec("hook.stop", {}, 0, "s1", "other"),
        rec("tool.x-y", {}, 0, "s2"),
        { v: 1, id: "n", ts: new Date(T0).toISOString(), type: "hook.stop", source: "claude-code", data: { x: 1 } },
        { v: 1, id: "m", ts: new Date(T0).toISOString(), type: "hook.stop", source: "claude-code", data: null },
      ],
      NOW,
    );
    assert.equal(rows.length, 0);
  });
  test("order: needs-you (oldest first), stuck, working, idle, ended", () => {
    const records = [
      rec("hook.session-start", {}, 0, "idle"),
      rec("hook.user-prompt-submit", {}, 1, "working"),
      rec("hook.stop-failure", {}, 2, "stuck"),
      rec("hook.permission-request", {}, 8, "need-new"),
      rec("hook.permission-request", {}, 3, "need-old"),
      rec("hook.session-end", {}, 4, "ended"),
    ];
    assert.deepEqual(foldStatus(records, NOW).map((r) => r.session), ["need-old", "need-new", "stuck", "working", "idle", "ended"]);
  });
  test("ties are broken by lastTs, newest first", () => {
    const records = [rec("hook.stop", {}, 1, "a"), rec("hook.stop", {}, 5, "b")];
    assert.deepEqual(foldStatus(records, NOW).map((r) => r.session), ["b", "a"]);
  });
  test("input records are not mutated", () => {
    const records = [rec("hook.user-prompt-submit", { cwd: "/x/y" }), rec("hook.permission-request", { tool_name: "Bash" }, 1)];
    const before = structuredClone(records);
    foldStatus(records, NOW);
    assert.deepEqual(records, before);
  });
});
