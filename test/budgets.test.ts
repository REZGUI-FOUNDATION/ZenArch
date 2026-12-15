import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { type BudgetRule, DEFAULT_BUDGETS, describeHit, overBudget, quotaWarning, withDefaultBudgets } from "../src/core/budgets.ts";
import { buildSitrep, sitrepMarkdown } from "../src/core/sitrep.ts";

const rules: BudgetRule[] = [
  { metric: "tool-calls", limit: 100, action: "warn" },
  { metric: "tool-calls", limit: 200, action: "stop" },
  { metric: "tool-calls", project: "big", limit: 1000, action: "stop" },
  { metric: "minutes", agent: "night", limit: 60, action: "stop" },
  { metric: "minutes", agent: "night", limit: 30, action: "stop" },
];

describe("budgets (P4-039)", () => {
  it("under, at and over a limit", () => {
    assert.deepEqual(overBudget(rules, { values: { "tool-calls": 99 } }), { warn: [], stop: [] });
    assert.deepEqual(overBudget(rules, { values: { "tool-calls": 100 } }).warn.map(describeHit), ["tool-calls 100 of 100"]);
    const over = overBudget(rules, { values: { "tool-calls": 250 } });
    assert.equal(over.warn.length, 1);
    assert.deepEqual(over.stop.map(describeHit), ["tool-calls 250 of 200"]);
  });

  it("the most specific rule applies, even when it is looser", () => {
    assert.deepEqual(overBudget(rules, { project: "big", values: { "tool-calls": 250 } }).stop, []);
    assert.deepEqual(overBudget(rules, { project: "big", values: { "tool-calls": 1000 } }).stop.map(describeHit), ["tool-calls 1000 of 1000 (project big)"]);
  });

  it("on a tie the lowest limit wins; a metric not recorded never fires", () => {
    assert.deepEqual(overBudget(rules, { agent: "night", values: { minutes: 31 } }).stop.map(describeHit), ["minutes 31 of 30 (agent night)"]);
    assert.deepEqual(overBudget(rules, { agent: "night", values: {} }), { warn: [], stop: [] });
    assert.deepEqual(overBudget([], { values: { "tool-calls": 1e9 } }), { warn: [], stop: [] });
  });

  it("default (board Q5, P4-042): no stop budget, a warn line at 80 % of the 5-hour limit", () => {
    assert.ok(DEFAULT_BUDGETS.every((r) => r.action === "warn"));
    assert.equal(quotaWarning(undefined), undefined, "not reported: no line");
    assert.equal(quotaWarning(79.4), undefined);
    assert.equal(quotaWarning(80), "5-hour limit at 80 % (budget warn at 80 %)");
    const own: BudgetRule[] = [{ metric: "limit-5h-percent", limit: 95, action: "stop" }];
    assert.deepEqual(withDefaultBudgets(own), own, "the human's rule replaces the default");
    assert.equal(quotaWarning(90, own), undefined);
    assert.equal(quotaWarning(96, own), "5-hour limit at 96 % (budget stop at 95 %)");
    assert.equal(overBudget(withDefaultBudgets([]), { values: { "tool-calls": 1e9, minutes: 1e9 } }).stop.length, 0, "nothing stops by default");
  });

  it("the report shows the line under Needs you", () => {
    const at = (h: number) => new Date(Date.UTC(2026, 11, 15, h));
    const report = (pct: number) => buildSitrep([], { from: at(0), to: at(1), rateLimits: { ts: "t", rate_limits: { five_hour: { used_percentage: pct } } } });
    assert.equal(report(50).quotaWarning, undefined);
    const md = sitrepMarkdown(report(85));
    assert.match(md, /## Needs you\n\n- 5-hour limit at 85 % \(budget warn at 80 %\)/);
    assert.doesNotMatch(md, /Nothing needs you/);
  });
});

describe("quota warning in the situation report (P4-042)", () => {
  it("shows under Needs you at 80 % of the 5-hour limit, and not below", async () => {
    const { buildSitrep, sitrepMarkdown } = await import("../src/core/sitrep.ts");
    const report = (pct: number) => buildSitrep([], { from: new Date(0), to: new Date(1000), rateLimits: { ts: "t", rate_limits: { five_hour: { used_percentage: pct } } } });
    const hot = report(85);
    assert.match(hot.quotaWarning ?? "", /5-hour limit at 85 %/);
    assert.match(sitrepMarkdown(hot), /## Needs you\n\n- 5-hour limit at 85 %/);
    assert.equal(report(50).quotaWarning, undefined);
    assert.match(sitrepMarkdown(report(50)), /Nothing needs you\./);
  });
});
