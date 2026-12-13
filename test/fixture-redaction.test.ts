import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { redactRecords } from "../scripts/fixture-from-journal.mjs";

const SECRET_TEXT = "please fix my login, password hunter2";
function full(ts: string, session: string, cwd: string, extra: Record<string, unknown> = {}) {
  return {
    v: 1,
    id: "2f9f0b89-168d-44a7-80ba-a077d0460fc8",
    ts,
    type: "hook.post-tool-use",
    source: "claude-code",
    data: {
      session_id: session,
      transcript_path: "C:\\Users\\someone\\.claude\\projects\\x.jsonl",
      cwd,
      hook_event_name: "PostToolUse",
      tool_name: "Bash",
      // Built from parts so secret scanners do not flag this test data.
      tool_input: { command: `curl -H '${"Author" + "ization"}: ${"sk-" + "ant-abcdef"}' /Users/someone/secret` },
      tool_response: { stdout: "ghp_abcdef" },
      prompt: SECRET_TEXT,
      message: SECRET_TEXT,
      model: { id: "claude-opus-5-5", display_name: "Opus (someone's)" },
      ...extra,
    },
  };
}

describe("fixture redaction", () => {
  test("secrets, paths, prompts and original ids do not survive", () => {
    const out = redactRecords([full("2026-12-13T12:00:00.000Z", "real-session-id-123", "C:\\Users\\someone\\Secret Project")]);
    const text = JSON.stringify(out);
    for (const bad of ["C:\\\\", "/Users/", "sk-", "ghp_", "hunter2", "login", "real-session-id-123", "someone", "Secret", "2f9f0b89", "transcript", "tool_input"]) {
      assert.equal(text.includes(bad), false, `leaked ${bad}`);
    }
    assert.deepEqual(out[0]!.data, { hook_event_name: "PostToolUse", session_id: "s1", tool_name: "Bash", cwd: "/work/p1", model: "claude-opus-5-5" });
    assert.equal(out[0]!.id, "e1");
  });
  test("session and cwd mapping are stable and in order of first appearance", () => {
    const out = redactRecords([
      full("2026-12-13T12:00:00.000Z", "aaa", "/home/x/one"),
      full("2026-12-13T12:00:01.000Z", "bbb", "/home/x/two"),
      full("2026-12-13T12:00:02.000Z", "aaa", "/home/x/one"),
    ]);
    assert.deepEqual(out.map((r) => r.data.session_id), ["s1", "s2", "s1"]);
    assert.deepEqual(out.map((r) => r.data.cwd), ["/work/p1", "/work/p2", "/work/p1"]);
  });
  test("time shift starts at 2026-01-01 and keeps gaps", () => {
    const out = redactRecords([
      full("2026-12-13T12:00:00.000Z", "a", "/x"),
      full("2026-12-13T12:00:00.250Z", "a", "/x"),
      full("2026-12-13T12:10:00.000Z", "a", "/x"),
    ]);
    assert.deepEqual(out.map((r) => r.ts), ["2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.250Z", "2026-01-01T00:10:00.000Z"]);
  });
  test("tool names, models and short words follow the allow-list", () => {
    const out = redactRecords([
      full("2026-12-13T12:00:00.000Z", "a", "/x", { tool_name: "mcp__server__do", model: "my secret model", error: "rate_limit", notification_type: "permission_prompt", reason: "has spaces and /paths", agent_type: "general-purpose" }),
      full("2026-12-13T12:00:01.000Z", "a", "/x", { tool_name: "bad name!", model: "claude-sonnet-5-5", error: "Exit code 1\nlong output" }),
    ]);
    assert.equal(out[0]!.data.tool_name, "mcp");
    assert.equal(out[0]!.data.model, undefined);
    assert.equal(out[0]!.data.error, "rate_limit");
    assert.equal(out[0]!.data.notification_type, "permission_prompt");
    assert.equal(out[0]!.data.reason, undefined);
    assert.equal(out[0]!.data.agent_type, "general-purpose");
    assert.equal(out[1]!.data.tool_name, undefined);
    assert.equal(out[1]!.data.model, "claude-sonnet-5-5");
    assert.equal(out[1]!.data.error, undefined);
  });
});
