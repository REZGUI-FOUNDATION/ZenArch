import assert from "node:assert/strict";
import { test } from "node:test";
import type { ControlRecord, Source } from "../src/core/control.ts";
import { foldOperations, stagesOfOperation } from "../src/core/operations.ts";
import { parsePlan, planToOperation } from "../src/core/plan.ts";
import type { Plan } from "../src/core/plan.ts";

const human: Source = { kind: "human" };
const zen: Source = { kind: "automation", id: "zenarch" };
const st = (id: string, after: string[] = [], who: unknown = { kind: "any" }) => ({ id, title: `do ${id}`, role: "build", who, after, check: { kind: "tests", detail: "" }, limits: { minutes: 30, attempts: 2 } });
const plan = (parsePlan({ goal: "g", steps: [st("a"), st("b"), st("c", ["a", "b"])] }) as { plan: Plan }).plan;
let seq = 0;
const rec = (source: Source, op: string, data?: unknown): ControlRecord => ({ v: 1, seq: ++seq, ts: `2026-12-18T10:00:${String(seq).padStart(2, "0")}.000Z`, source, op, id: "op-00000001", ...(data === undefined ? {} : { data }) });
const create = (): ControlRecord => rec(zen, "op.create", planToOperation(plan));

test("a plan from ZenArch is a proposal; the person accepts; two steps run side by side; c waits for both", () => {
  const log = [create(), rec(human, "op.accept"), rec(zen, "op.step.start", { step: "a", task: "t-00000001" }), rec(zen, "op.step.start", { step: "b" }), rec(zen, "op.step.start", { step: "c" })];
  const { operations, problems } = foldOperations(log);
  assert.equal(problems.length, 1);
  assert.match(problems[0]!, /out of order/);
  assert.deepEqual(operations[0]!.steps.map((s) => s.state), ["running", "running", "waiting"]);
  assert.equal(operations[0]!.steps[0]!.task, "t-00000001");
  assert.deepEqual(stagesOfOperation(operations[0]!), [["a", "b"], ["c"]]);
  assert.equal(foldOperations([create()]).operations[0]!.state, "proposed");
});

test("a check failure sends back once; the second failure pauses with ZEN-PLAN-02; retry resumes; stop offers compensation for done steps", () => {
  const log = [
    create(), rec(human, "op.accept"),
    rec(zen, "op.step.start", { step: "a" }), rec(zen, "op.step.check", { step: "a", receipt: "r-1" }), rec(zen, "op.step.sendback", { step: "a", reason: "no test run" }),
    rec(zen, "op.step.check", { step: "a", receipt: "r-2" }), rec(zen, "op.step.sendback", { step: "a", reason: "again" }),
    rec(zen, "op.step.failed", { step: "a", reason: "no test run" }),
  ];
  let { operations, problems } = foldOperations(log);
  assert.equal(problems.length, 1, "a third try is refused");
  let op = operations[0]!;
  assert.equal(op.state, "paused");
  assert.deepEqual(op.pause, { code: "ZEN-PLAN-02", step: "a", reason: "no test run" });
  assert.equal(op.steps[0]!.sentBack, "no test run");
  assert.equal(foldOperations([...log, rec(zen, "op.step.start", { step: "b" })]).problems.length, 2, "nothing starts while paused");
  op = foldOperations([...log, rec(human, "op.step.retry", { step: "a", who: { kind: "agent", id: "session:x" } })]).operations[0]!;
  assert.equal(op.state, "running");
  assert.deepEqual(op.steps[0]!.who, { kind: "agent", id: "session:x" });
  assert.equal(op.steps[0]!.state, "waiting");
  const done = [...log.slice(0, 3), rec(zen, "op.step.done", { step: "a", receipt: "r-9" }), rec(zen, "op.step.start", { step: "b" }), rec(human, "op.stop")];
  op = foldOperations(done).operations[0]!;
  assert.equal(op.state, "compensating");
  assert.equal(op.steps[1]!.state, "failed");
  assert.equal(foldOperations([create(), rec(human, "op.accept"), rec(human, "op.stop")]).operations[0]!.state, "stopped");
});

test("budget pause and resume; a change keeps what ran; only ZenArch pauses, only the human resumes or changes", () => {
  const base = [create(), rec(human, "op.accept"), rec(zen, "op.step.start", { step: "a" })];
  let r = foldOperations([...base, rec(zen, "op.pause", { reason: "tool-calls 120 of 100" })]);
  assert.equal(r.operations[0]!.pause?.code, "ZEN-PLAN-03");
  r = foldOperations([...base, rec(zen, "op.pause", {}), rec(human, "op.resume")]);
  assert.equal(r.operations[0]!.state, "running");
  assert.equal(foldOperations([...base, rec(human, "op.pause", {})]).problems.length, 1);
  assert.equal(foldOperations([...base, rec(zen, "op.resume")]).problems.length, 1);
  const edited = { title: "g", goal: "g2", steps: planToOperation({ ...plan, steps: plan.steps.map((s) => (s.id === "b" ? { ...s, title: "new b" } : s)) }).steps };
  r = foldOperations([...base, rec(human, "op.change", edited)]);
  assert.deepEqual(r.problems, []);
  assert.equal(r.operations[0]!.steps[1]!.title, "new b");
  assert.equal(r.operations[0]!.steps[0]!.state, "running");
  const without = { title: "g", steps: planToOperation({ ...plan, steps: plan.steps.slice(1).map((s) => ({ ...s, after: [] })) }).steps };
  assert.match(foldOperations([...base, rec(human, "op.change", without)]).problems[0]!, /already ran/);
  assert.equal(foldOperations([...base, rec(zen, "op.change", edited)]).problems.length, 1);
});

test("a human check takes the person's verdict only", () => {
  const humanPlan = (parsePlan({ goal: "g", steps: [{ ...st("a"), check: { kind: "human", detail: "" } }] }) as { plan: Plan }).plan;
  const base = [rec(zen, "op.create", planToOperation(humanPlan)), rec(human, "op.accept"), rec(zen, "op.step.start", { step: "a" })];
  assert.equal(foldOperations([...base, rec(human, "op.step.verdict", { step: "a", verdict: "pass" })]).operations[0]!.steps[0]!.verdict, "pass");
  assert.equal(foldOperations([...base, rec(zen, "op.step.verdict", { step: "a", verdict: "pass" })]).problems.length, 1);
  assert.equal(foldOperations([create(), rec(human, "op.accept"), rec(zen, "op.step.start", { step: "a" }), rec(human, "op.step.verdict", { step: "a", verdict: "pass" })]).problems.length, 1);
});
