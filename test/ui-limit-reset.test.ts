import assert from "node:assert/strict";
import { test } from "node:test";
import { nextReset, resetAt, resetClock } from "../ui/src/lib/limit-reset.ts";
import { toShow } from "../ui/src/lib/problems.ts";
import type { Problem } from "../ui/src/lib/problems.ts";

test("the reset time is read from Claude's own words, defensively", () => {
  assert.deepEqual(resetClock("You've hit your session limit · resets 3:45pm"), { h: 15, m: 45 });
  assert.deepEqual(resetClock("limit reached · resets 12am"), { h: 0, m: 0 });
  assert.deepEqual(resetClock("resets at 17:05"), { h: 17, m: 5 });
  assert.deepEqual(resetClock("resets 9pm (Africa/Algiers)", "Africa/Algiers"), { h: 21, m: 0 });
  assert.equal(resetClock("resets 9pm (America/New_York)", "Africa/Algiers"), undefined, "another zone: no time rather than a wrong one");
  for (const bad of ["usage limit reached", "resets 13pm", "resets 25:00", "resets 3:75pm", "resets Dec 20"]) assert.equal(resetClock(bad), undefined, bad);
});

test("the next reset is today, or tomorrow when the hour has passed", () => {
  const now = new Date(2026, 11, 19, 16, 0);
  assert.equal(nextReset({ h: 17, m: 30 }, now).getTime(), new Date(2026, 11, 19, 17, 30).getTime());
  assert.equal(nextReset({ h: 3, m: 45 }, now).getTime(), new Date(2026, 11, 20, 3, 45).getTime());
  assert.equal(resetAt("no time here", now), undefined);
});

test("a chat reply's fault is no notice on every page; other problems still are", () => {
  const p = (code: string): Problem => ({ code, level: "weak", action: "retry", sentence: { en: "", ar: "" }, doing: { en: "", ar: "" }, count: 1, seen: false } as unknown as Problem);
  const { shown } = toShow([p("ZEN-CLAUDE-05"), p("ZEN-CLAUDE-04"), p("ZEN-CLAUDE-03"), p("ZEN-CLAUDE-01"), p("ZEN-CORE-02")]);
  assert.deepEqual(shown.map((x) => x.code), ["ZEN-CLAUDE-01", "ZEN-CORE-02"]);
});
