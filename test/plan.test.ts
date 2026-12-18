import assert from "node:assert/strict";
import { test } from "node:test";
import { checkPlan, diffPlans, operationToPlan, parsePlan, planToOperation, stagesOf } from "../src/core/plan.ts";
import type { Plan } from "../src/core/plan.ts";

const step = (id: string, after: string[] = [], extra: Record<string, unknown> = {}) => ({ id, title: `do ${id}`, role: "build", after, check: { kind: "human", detail: "" }, ...extra });
const plan = (steps: unknown[]) => ({ goal: "make a tiny app", steps });

test("a good plan parses with defaults filled in", () => {
  const r = parsePlan(plan([step("s1"), step("s2", ["s1"])]));
  assert.ok("plan" in r);
  assert.deepEqual(r.plan.steps[0]!.who, { kind: "any" });
  assert.deepEqual(r.plan.steps[0]!.limits, { minutes: 60, attempts: 2 });
});

test("checkPlan refuses loops, unknown after, too many steps and attempts, long steps, unknown ids", () => {
  const bad = (steps: unknown[], known?: Set<string>) => {
    const r = parsePlan(plan(steps), known === undefined ? undefined : { ids: known });
    assert.ok("errors" in r, JSON.stringify(r));
    return r.errors.join("|");
  };
  assert.match(bad([step("s1", ["s1"])]), /waits for itself/);
  assert.match(bad([step("s1", ["s2"]), step("s2", ["s1"])]), /not an earlier step/);
  assert.match(bad([step("s1", ["zz"])]), /zz is not an earlier step/);
  assert.match(bad(Array.from({ length: 21 }, (_, i) => step(`s${i + 1}`))), /at most 20 steps/);
  assert.match(bad([step("s1", [], { limits: { minutes: 60, attempts: 3 } })]), /attempts is 1 to 2/);
  assert.match(bad([step("s1", [], { limits: { minutes: 481, attempts: 2 } })]), /minutes is 1 to 480/);
  assert.match(bad([step("s1"), step("s1")]), /used twice/);
  assert.match(bad([step("s1", [], { who: { kind: "agent", id: "agent:x/y" } })], new Set(["session:a"])), /not a known agent/);
  assert.match(bad([step("s1", [], { role: "nope" })]), /steps\.0\.role/);
  assert.match(bad([]), /at least 1 step/);
  assert.equal(parsePlan(plan([step("s1", [], { who: { kind: "agent", id: "session:a" } })]), { ids: new Set(["session:a"]) }).hasOwnProperty("plan"), true);
});

test("stagesOf puts a step one column right of the last step it needs", () => {
  const p = parsePlan(plan([step("a"), step("b"), step("c", ["a"]), step("d", ["a", "c"]), step("e", ["b"])]));
  assert.ok("plan" in p);
  assert.deepEqual(stagesOf(p.plan), [["a", "b"], ["c", "e"], ["d"]]);
});

test("planToOperation keeps ids, after and who; operationToPlan returns the plan; diff names changes", () => {
  const p = (parsePlan(plan([step("a"), step("b", ["a"], { who: { kind: "human" }, role: "human" })])) as { plan: Plan }).plan;
  const op = planToOperation(p);
  assert.equal(op.title, "make a tiny app");
  assert.deepEqual(op.steps.map((s) => [s.id, s.after, s.action.kind]), [["a", [], "plan.delegate"], ["b", ["a"], "plan.human-step"]]);
  assert.deepEqual(operationToPlan(op), p);
  const q: Plan = { ...p, steps: [p.steps[0]!, { ...p.steps[1]!, title: "other" }, { ...p.steps[0]!, id: "c" }] };
  assert.deepEqual(diffPlans(p, q), ["changed b: other", "added c: do a"]);
});
