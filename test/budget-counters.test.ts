import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { sessionCounters } from "../src/core/budget-counters.ts";
import { overBudget } from "../src/core/budgets.ts";
import type { JournalRecord } from "../src/core/journal.ts";

const rec = (min: number, type: string, data: Record<string, unknown>): JournalRecord => ({ v: 1, id: `${type}-${min}`, ts: new Date(Date.UTC(2026, 11, 15, 10, min)).toISOString(), type, source: "claude-code", data });
const now = new Date(Date.UTC(2026, 11, 15, 10, 45, 30));

describe("budget counters from the journal (P4-040)", () => {
  const records = [
    rec(0, "hook.session-start", { session_id: "a", cwd: "/work/site" }),
    rec(1, "hook.pre-tool-use", { session_id: "a", tool_name: "Bash" }),
    rec(2, "hook.post-tool-use", { session_id: "a", tool_name: "Bash" }),
    rec(3, "hook.pre-tool-use", { session_id: "a", tool_name: "Edit" }),
    rec(30, "hook.pre-tool-use", { session_id: "b", cwd: "C:\\work\\docs" }),
    rec(31, "zenarch.autorun.start", { session_id: "a" }),
    rec(32, "hook.pre-tool-use", { cwd: "/no/session" }),
  ];

  it("counts tool calls and minutes per session, with the project", () => {
    const c = sessionCounters(records, now);
    assert.deepEqual(c.get("a"), { project: "site", values: { "tool-calls": 2, minutes: 45 } });
    assert.deepEqual(c.get("b"), { project: "docs", values: { "tool-calls": 1, minutes: 15 } });
    assert.equal(c.size, 2);
  });

  it("feeds the budget check", () => {
    const c = sessionCounters(records, now).get("a")!;
    assert.equal(overBudget([{ metric: "minutes", project: "site", limit: 30, action: "stop" }], c).stop.length, 1);
    assert.equal(overBudget([{ metric: "tool-calls", limit: 3, action: "warn" }], c).warn.length, 0);
  });
});
