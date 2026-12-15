// P2-094: quiet hours hold back alerts below the chosen level, end to end over the pure parts: a situation
// report gives alerts (P2-091), the quiet hours route them (P2-092), and the browser sends one digest later.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ATTENTION_LEVELS, alertsFromSitrep, rank } from "../src/core/attention.ts";
import { PASS_LEVELS, routeAt } from "../src/core/quiet-hours.ts";
import type { Sitrep } from "../src/core/sitrep.ts";
import { applyQuiet, isQuietAt } from "../ui/src/lib/quiet.ts";

const night = { on: true, from: "22:00", to: "07:00", passes: "critical" } as const;
const inQuiet = new Date(2026, 11, 15, 23, 30);
const outside = new Date(2026, 11, 16, 9, 0);

test("every level below the chosen one waits, the chosen one and above pass", () => {
  for (const passes of PASS_LEVELS) {
    for (const level of ATTENTION_LEVELS) {
      const want = rank(level) <= rank(passes) ? "now" : "digest";
      assert.equal(routeAt({ ...night, passes }, level, inQuiet), want, `${level} with ${passes}`);
      assert.equal(routeAt({ ...night, passes }, level, outside), "now", `${level} outside the hours`);
      assert.equal(routeAt({ ...night, on: false, passes }, level, inQuiet), "now", `${level} with the hours off`);
    }
  }
});

test("a report at night: only the secret written reaches the human now", () => {
  const report: Sitrep = {
    from: "2026-12-15T00:00:00.000Z", to: "2026-12-15T22:30:00.000Z", agents: [], autoRuns: [], contacts: [],
    quota: { recorded: true, ts: "2026-12-15T22:20:00.000Z", fiveHourPct: 92 }, quotaWarning: "5-hour limit at 92 % (budget warn at 80 %)",
    sessions: [{ session: "s1", state: "stuck", ended: false, prompts: 1, toolCalls: 3, toolFailures: 3, filesChanged: [] }],
    needsYou: [{ session: "s2", reason: "permission", tool: "Bash", since: "2026-12-15T22:25:00.000Z", waitingMs: 300_000 }],
    secretsWritten: [{ session: "s3", file: "app.env", kinds: ["aws"], at: "2026-12-15T22:10:00.000Z" }],
  };
  const routed = alertsFromSitrep(report).map((a) => [a.kind, routeAt(night, a.level, inQuiet)]);
  assert.deepEqual(routed, [["secret-written", "now"], ["permission", "digest"], ["quota", "digest"], ["stuck", "digest"]]);
});

test("the browser holds Needs-you alerts in the hours and sends one digest when they end", () => {
  let held = 0;
  const seen: string[] = [];
  const steps: [Date, string[]][] = [[new Date(2026, 11, 15, 22, 5), ["a"]], [new Date(2026, 11, 16, 1, 0), ["b", "c"]], [new Date(2026, 11, 16, 6, 59), []], [new Date(2026, 11, 16, 7, 0), []], [new Date(2026, 11, 16, 7, 1), []]];
  for (const [at, fresh] of steps) {
    const q = applyQuiet({ fresh, notify: fresh.length > 0, sound: fresh.length > 0 }, isQuietAt(night, at), night.passes, held);
    held = q.held;
    if (q.notify || q.sound) seen.push(`alert ${at.getHours()}`);
    if (q.digest > 0) seen.push(`digest ${q.digest} at ${at.getHours()}:${String(at.getMinutes()).padStart(2, "0")}`);
  }
  assert.deepEqual(seen, ["digest 3 at 7:00"]);
  assert.equal(held, 0);
});
