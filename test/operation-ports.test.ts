import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { startDelegation } from "../src/core/delegations.ts";
import { realPorts } from "../src/core/operation-ports.ts";
import { tick } from "../src/core/operation-runner.ts";
import { answerOperation, createOperation, readOperations } from "../src/core/operations.ts";
import { parsePlan, planToOperation } from "../src/core/plan.ts";
import type { Plan } from "../src/core/plan.ts";
import { HANDLERS } from "../src/core/request-action.ts";
import { readTasks } from "../src/core/tasks.ts";
import { saveBudgets } from "../src/core/budget-store.ts";
import { auditBetween } from "../src/core/audit-read.ts";

const st = (id: string, after: string[] = [], extra: Record<string, unknown> = {}) => ({ id, title: `do ${id}`, role: "build", after, check: { kind: "tests", detail: "" }, ...extra });

test("the real ports make each task and hand it off through requestAction, audited, and open a human step", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-ports-"));
  try {
    const p = (parsePlan({ goal: "tiny app", steps: [st("a"), st("h", ["a"], { who: { kind: "human" }, role: "human", check: { kind: "human", detail: "" } })] }) as { plan: Plan }).plan;
    const id = createOperation(home, { kind: "automation", id: "zenarch" }, planToOperation(p));
    answerOperation(home, { kind: "human" }, id, "accept");
    const handed: string[] = [];
    const handlers = { ...HANDLERS, "task.handoff": (h: string, a: { target: string; source: { kind: "human" | "agent" | "automation" | "device"; id?: string } }, now: Date) => {
      handed.push(a.target);
      startDelegation(h, { kind: "human" }, { task: a.target, lead: "session:fake-1", via: "launch" }, now);
      return { task: a.target };
    } };
    const ports = realPorts(home, { ctx: { handlers } });
    const r = await tick(home, id, ports);
    assert.deepEqual(r.started, ["a"], JSON.stringify([r, readOperations(home).operations[0]!.pause]));
    assert.equal(handed.length, 1);
    const op = readOperations(home).operations[0]!;
    assert.equal(op.steps[0]!.state, "running");
    assert.ok(readTasks(home).tasks.some((t) => t.id === op.steps[0]!.task && t.status === "ready" && t.goal.includes("Your step")));
    const actions = auditBetween(home, new Date(Date.now() - 60_000), new Date(Date.now() + 60_000)).map((e) => e.action);
    for (const a of ["action.allow", "op.step.start"]) assert.ok(actions.includes(a), `${a} in ${actions.join(",")}`);
    // The next tick, with the report in: the human step opens only after a is done.
    assert.deepEqual((await tick(home, id, ports)).started, []);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the plan budget adds the tool calls of the sessions of its steps and pauses at a stop rule", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-ports-"));
  try {
    const p = (parsePlan({ goal: "g", steps: [st("a"), st("b", ["a"])] }) as { plan: Plan }).plan;
    const id = createOperation(home, { kind: "automation", id: "zenarch" }, planToOperation(p));
    answerOperation(home, { kind: "human" }, id, "accept");
    const handlers = { ...HANDLERS, "task.handoff": (h: string, a: { target: string }, now: Date) => (startDelegation(h, { kind: "human" }, { task: a.target, lead: "session:s1", via: "launch" }, now), { task: a.target }) };
    saveBudgets(home, { kind: "human" }, [{ metric: "tool-calls", limit: 3, action: "stop" }]);
    const calls = (n: number) => Array.from({ length: n }, (_, i) => ({ v: 1 as const, id: String(i), ts: new Date().toISOString(), type: "hook.pre-tool-use", data: { session_id: "s1" } }));
    let n = 2;
    const ports = realPorts(home, { ctx: { handlers }, records: () => calls(n) });
    assert.deepEqual((await tick(home, id, ports)).started, ["a"]);
    n = 3;
    assert.equal((await tick(home, id, ports)).paused, "ZEN-PLAN-03");
    assert.match(readOperations(home).operations[0]!.pause!.reason, /tool-calls 3 of 3/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
