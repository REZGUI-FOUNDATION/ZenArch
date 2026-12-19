// Chaos test (task P4-055, design docs/design/P4-008-chaos.md): a session killed without its end hook.
// The hook lines go through the real sensor into a temp journal. The session never shows "working"
// forever: after the stale time (10 minutes, board answer on issue #47) it is "unknown", and after 3 hours with no
// signal "probably closed" (board 18/12/2026, audit 2.5). Silence is not a block, so it is never "stuck".
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { Journal } from "../src/core/journal.ts";
import { buildSitrep } from "../src/core/sitrep.ts";
import { DEFAULT_STATUS_OPTIONS } from "../src/core/status.ts";
import { buildEvent, record } from "../src/sensors/observe.mjs";

const T0 = Date.parse("2026-12-15T10:00:00Z");
const hook = (home: string, event: string, at: number, extra: Record<string, unknown> = {}) =>
  record(home, buildEvent(JSON.stringify({ hook_event_name: event, session_id: "killed", cwd: "/work/site", ...extra }), false), new Date(at));

describe("a session killed without its end hook (P4-055, milestone M4-H)", () => {
  it("is working, then unknown after the stale time, then probably closed; never working or stuck forever", () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-killed-"));
    hook(home, "SessionStart", T0);
    hook(home, "UserPromptSubmit", T0 + 1000, { prompt: "build it" });
    hook(home, "PreToolUse", T0 + 2000, { tool_name: "Bash", tool_input: { command: "npm test" } });
    // The process is killed here: no PostToolUse, no Stop, no SessionEnd.
    const at = (ms: number) => {
      const to = new Date(T0 + ms);
      return buildSitrep(new Journal(home).readAll().records, { from: new Date(T0 - 60_000), to }).sessions.find((s) => s.session === "killed")!;
    };
    assert.equal(at(60_000).state, "working");
    const stale = DEFAULT_STATUS_OPTIONS.staleMs;
    const unknown = at(stale + 2001);
    assert.equal(unknown.state, "idle", "not counted as working");
    assert.equal(unknown.silence, "unknown");
    assert.equal(unknown.blocker, undefined, "silence is not a block");
    const closed = at(6 * 3_600_000);
    assert.equal(closed.silence, "probably-closed");
    assert.equal(closed.state, "idle");
  });
});
