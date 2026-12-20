import assert from "node:assert/strict";
import { test } from "node:test";

import { CounterFold, sessionCounters } from "../src/core/budget-counters.ts";
import type { JournalRecord } from "../src/core/journal.ts";

const rec = (ts: string, type: string): JournalRecord => ({ v: 1, id: `${type}-${ts}`, ts, type, source: "claude-code", data: { session_id: "a", cwd: "/w/site" } });
const now = new Date(Date.UTC(2026, 11, 15, 10, 10, 30));

test("one bad timestamp does not turn the minutes into NaN (#784)", () => {
  const c = sessionCounters([rec("bad", "hook.pre-tool-use"), rec("2026-12-15T10:00:00.000Z", "hook.session-start"), rec("2026-12-15T10:05:00.000Z", "hook.pre-tool-use")], now).get("a");
  assert.deepEqual(c, { project: "site", values: { "tool-calls": 2, minutes: 10 } }, "the bad line still counts as a tool call");
  const later = sessionCounters([rec("2026-12-15T10:00:00.000Z", "hook.session-start"), rec("not a date", "hook.session-start")], now).get("a");
  assert.equal(later?.values["minutes"], 10);
});

test("a session with only bad timestamps has 0 minutes, not NaN (#784)", () => {
  const fold = new CounterFold();
  fold.add(rec("bad", "hook.pre-tool-use"));
  assert.deepEqual(fold.counters(now).get("a")?.values, { "tool-calls": 1, minutes: 0 });
  fold.add(rec("2026-12-15T10:02:00.000Z", "hook.pre-tool-use"));
  assert.equal(fold.counters(now).get("a")?.values["minutes"], 8);
});
