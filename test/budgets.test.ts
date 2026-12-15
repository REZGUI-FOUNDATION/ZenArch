import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { type BudgetRule, describeHit, overBudget } from "../src/core/budgets.ts";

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
});
