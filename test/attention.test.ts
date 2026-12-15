import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ALERT_LEVEL, ATTENTION_LEVELS, DELIVERY, WHY_MAX, adjust, alertsFromSitrep, oneLine, route } from "../src/core/attention.ts";
import type { Sitrep } from "../src/core/sitrep.ts";

const empty: Sitrep = { from: "2026-12-15T00:00:00.000Z", to: "2026-12-15T10:00:00.000Z", sessions: [], needsYou: [], agents: [], autoRuns: [], contacts: [], quota: { recorded: false, why: "no status line yet" } };

describe("attention levels (P2-091)", () => {
  it("gives each example of the board its level", () => {
    assert.equal(ALERT_LEVEL["deny-list"], "critical");
    assert.equal(ALERT_LEVEL["secret-written"], "critical");
    assert.equal(ALERT_LEVEL.permission, "decision");
    assert.equal(ALERT_LEVEL.question, "decision");
    assert.equal(ALERT_LEVEL.stuck, "important");
    assert.equal(ALERT_LEVEL.quota, "important");
    assert.equal(ALERT_LEVEL["task-done"], "info");
    assert.equal(ALERT_LEVEL["backup-done"], "background");
  });

  it("says what each level does", () => {
    assert.deepEqual(ATTENTION_LEVELS.map((l) => [DELIVERY[l].sound, DELIVERY[l].notify, DELIVERY[l].silent, DELIVERY[l].card, DELIVERY[l].activity]), [
      [true, true, false, false, true],
      [false, true, false, true, true],
      [false, true, true, false, true],
      [false, false, false, false, true],
      [false, false, false, false, false],
    ]);
  });

  it("never lowers a security alert, and may raise or lower an ordinary one", () => {
    assert.equal(adjust("secret-written", "background"), "critical");
    assert.equal(adjust("deny-list", "info"), "critical");
    assert.equal(adjust("stuck", "critical"), "critical");
    assert.equal(adjust("stuck", "info"), "info");
  });

  it("quiet hours let only critical through", () => {
    assert.equal(route("critical", true), "now");
    for (const l of ["decision", "important", "info", "background"] as const) {
      assert.equal(route(l, true), "digest");
      assert.equal(route(l, false), "now");
    }
  });

  it("keeps why now on one short line", () => {
    assert.equal(oneLine("a\n  b\tc "), "a b c");
    const long = oneLine("x".repeat(500));
    assert.equal(long.length, WHY_MAX);
    assert.ok(long.endsWith("…"));
  });

  it("turns a report into alerts, highest level first, with why now", () => {
    const report: Sitrep = {
      ...empty,
      sessions: [
        { session: "s1", project: "app", state: "stuck", ended: false, prompts: 1, toolCalls: 4, toolFailures: 3, filesChanged: [], blocker: "3 tool failures in a row" },
        { session: "s2", state: "stuck", ended: true, prompts: 0, toolCalls: 0, toolFailures: 0, filesChanged: [] },
      ],
      needsYou: [
        { session: "s3", reason: "permission", tool: "Bash", since: "2026-12-15T09:58:00.000Z", waitingMs: 120_000 },
        { session: "s4", reason: "elicitation", since: "2026-12-15T09:59:30.000Z", waitingMs: 30_000 },
      ],
      decisions: [{ id: "d1", tool: "Write", session: "s3", since: "2026-12-15T09:58:00.000Z", waitingMs: 60_000 }],
      secretsWritten: [{ session: "s5", file: "app.env", kinds: ["aws"], at: "2026-12-15T09:00:00.000Z" }],
      quota: { recorded: true, ts: "2026-12-15T09:50:00.000Z", fiveHourPct: 91 },
      quotaWarning: "5-hour limit at 91 % (budget warn at 80 %)",
    };
    const alerts = alertsFromSitrep(report);
    assert.deepEqual(alerts.map((a) => [a.kind, a.level, a.why]), [
      ["secret-written", "critical", "A secret (aws) was written to app.env."],
      ["permission", "decision", "Write waits for your answer, for 1 minute."],
      ["question", "decision", "An agent asks you a question, for under a minute."],
      ["quota", "important", "5-hour limit at 91 % (budget warn at 80 %)."],
      ["stuck", "important", "The session is stuck: 3 tool failures in a row"],
    ]);
    assert.equal(alerts[4]?.project, "app");
  });

  it("gives no alert for a calm report", () => {
    assert.deepEqual(alertsFromSitrep(empty), []);
  });
});
