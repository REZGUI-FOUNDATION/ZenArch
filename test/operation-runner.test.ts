import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { readOperations, recordOperation, createOperation, answerOperation } from "../src/core/operations.ts";
import { checkStep, planReport, stepGoal, tick, tickAll } from "../src/core/operation-runner.ts";
import type { RunnerPorts } from "../src/core/operation-runner.ts";
import { parsePlan, planToOperation } from "../src/core/plan.ts";
import type { Plan } from "../src/core/plan.ts";
import { readReceipts, writeReceipt } from "../src/core/receipts.ts";
import type { Receipt } from "../src/core/receipts.ts";

const human = { kind: "human" } as const;
const zen = { kind: "automation", id: "zenarch" } as const;
const st = (id: string, after: string[] = [], extra: Record<string, unknown> = {}) => ({ id, title: `do ${id}`, role: "build", after, check: { kind: "tests", detail: "" }, ...extra });
const plan = (steps: unknown[]): Plan => (parsePlan({ goal: "tiny app", steps }) as { plan: Plan }).plan;

interface Fake { home: string; ports: RunnerPorts; made: string[]; handed: string[]; sent: { task: string; reason: string }[]; raised: string[]; slots: { free: number }; budget: { hit?: string }; released: string[]; humanStates: Map<string, "open" | "done" | "declined">; clock: { at: Date } }
function fake(): Fake {
  const home = mkdtempSync(path.join(tmpdir(), "zen-runner-"));
  const f = { home, made: [] as string[], handed: [] as string[], sent: [] as { task: string; reason: string }[], raised: [] as string[], slots: { free: 2 }, budget: {} as { hit?: string }, released: [] as string[], humanStates: new Map<string, "open" | "done" | "declined">(), clock: { at: new Date("2026-12-18T10:00:00Z") } } as Fake;
  let n = 0;
  f.ports = {
    freeSlots: () => f.slots.free, pickAgent: () => undefined, teamLead: () => undefined,
    createTask: async () => { const t = `t-${String(++n).padStart(8, "0")}`; f.made.push(t); return { task: t }; },
    handoff: async (task) => { f.handed.push(task); return { ok: true }; },
    receipts: (task) => readReceipts(home).receipts.filter((r) => r.task === task),
    humanStep: (task) => f.humanStates.get(task),
    fileExists: () => false, testCommands: () => [],
    sendBack: (task, reason) => void f.sent.push({ task, reason }), release: (task) => void f.released.push(task),
    budget: () => f.budget.hit,
    humanReceipt: (task, step, note) => writeReceipt(home, { task, action: "plan.human-step", askedBy: human, ran: { kind: "human", target: step.id }, proof: { files: [], commands: [] }, effect: note, undo: "none" }),
    raise: (code) => void f.raised.push(code), now: () => f.clock.at,
  };
  return f;
}
const report = (home: string, task: string, tests: boolean | undefined): Receipt => writeReceipt(home, { task, action: "task.report", askedBy: { kind: "agent", id: "a" }, ran: { kind: "report", target: task }, claim: { summary: "done" }, proof: { files: [{ path: "app.js", exists: true }], commands: tests === undefined ? [] : [{ command: "npm test", ok: tests }] }, effect: "edited", undo: "none" });
const start = (home: string, p: Plan, godmode = false): string => {
  const id = createOperation(home, zen, planToOperation(p));
  answerOperation(home, human, id, "accept");
  void godmode;
  return id;
};
const op = (home: string, id: string) => readOperations(home).operations.find((o) => o.id === id)!;

test("two side-by-side steps start together within the cap; the third waits for both", async () => {
  const f = fake();
  try {
    const id = start(f.home, plan([st("a"), st("b"), st("c", ["a", "b"])]));
    const r = await tick(f.home, id, f.ports);
    assert.deepEqual(r.started, ["a", "b"]);
    assert.deepEqual(f.handed, f.made);
    assert.equal(op(f.home, id).steps[2]!.state, "waiting");
    // Cap of 1: only one of two starts.
    const g = fake();
    g.slots.free = 1;
    const id2 = start(g.home, plan([st("a"), st("b")]));
    const r2 = await tick(g.home, id2, g.ports);
    assert.deepEqual([r2.started, r2.waiting], [["a"], ["b"]]);
    rmSync(g.home, { recursive: true, force: true });
    // Both report with a test run: both done, then c starts with their results in its goal.
    for (const t of f.made) report(f.home, t, true);
    const r3 = await tick(f.home, id, f.ports);
    assert.deepEqual(r3.done, ["a", "b"]);
    assert.deepEqual(r3.started, ["c"]);
    assert.match(stepGoal(op(f.home, id), op(f.home, id).steps[2]!, new Map(readReceipts(f.home).receipts.map((r) => [r.id, r]))), /Results of the steps before yours/);
    report(f.home, f.made[2]!, true);
    const r4 = await tick(f.home, id, f.ports);
    assert.equal(r4.finished, true);
    assert.equal(op(f.home, id).state, "done");
    assert.match(planReport(op(f.home, id), new Map(readReceipts(f.home).receipts.map((r) => [r.id, r]))), /\| c \| do c \| done/);
  } finally {
    rmSync(f.home, { recursive: true, force: true });
  }
});

test("a failed check is sent back once, the second failure stops the step and asks (ZEN-PLAN-02); the person retries", async () => {
  const f = fake();
  try {
    const id = start(f.home, plan([st("a"), st("b", ["a"])]));
    await tick(f.home, id, f.ports);
    const task = f.made[0]!;
    report(f.home, task, undefined);
    let r = await tick(f.home, id, f.ports);
    assert.deepEqual(r.sentBack, ["a"]);
    assert.equal(f.sent.length, 1);
    assert.match(f.sent[0]!.reason, /no test run/);
    assert.equal(op(f.home, id).steps[0]!.state, "running");
    assert.equal(op(f.home, id).steps[0]!.attempt, 2);
    // Nothing new: the old receipt is not checked again.
    r = await tick(f.home, id, f.ports);
    assert.deepEqual([r.checking, r.sentBack, r.failed], [[], [], []]);
    report(f.home, task, false);
    r = await tick(f.home, id, f.ports);
    assert.deepEqual(r.failed, ["a"]);
    assert.equal(r.paused, "ZEN-PLAN-02");
    assert.deepEqual(f.raised, ["ZEN-PLAN-02"]);
    assert.equal(f.sent.length, 1, "only one send-back");
    assert.equal(op(f.home, id).state, "paused");
    assert.deepEqual((await tick(f.home, id, f.ports)).started, [], "nothing runs while it waits");
    // The person tries another agent: the step starts again as a new task.
    recordOperation(f.home, human, id, "op.step.retry", { step: "a", who: { kind: "agent", id: "session:x" } });
    r = await tick(f.home, id, f.ports);
    assert.deepEqual(r.started, ["a"]);
    assert.equal(op(f.home, id).steps[0]!.agent, "session:x");
    // The person stops: the done steps get compensation proposals, never run alone.
    report(f.home, f.made[1]!, true);
    await tick(f.home, id, f.ports);
    recordOperation(f.home, human, id, "op.stop");
    await tick(f.home, id, f.ports);
    assert.equal(op(f.home, id).state, "compensating");
    assert.equal(op(f.home, id).steps[0]!.comp, "proposed");
  } finally {
    rmSync(f.home, { recursive: true, force: true });
  }
});

test("a budget pauses the plan with ZEN-PLAN-03 and the person resumes it", async () => {
  const f = fake();
  try {
    const id = start(f.home, plan([st("a"), st("b", ["a"])]));
    await tick(f.home, id, f.ports);
    f.budget.hit = "tool-calls 120 of 100";
    const r = await tick(f.home, id, f.ports);
    assert.equal(r.paused, "ZEN-PLAN-03");
    assert.equal(op(f.home, id).pause?.reason, "tool-calls 120 of 100");
    delete f.budget.hit;
    recordOperation(f.home, human, id, "op.resume");
    report(f.home, f.made[0]!, true);
    assert.deepEqual((await tick(f.home, id, f.ports)).done, ["a"]);
  } finally {
    rmSync(f.home, { recursive: true, force: true });
  }
});

test("a human step waits for the person; a review check waits for the reviewer; the time limit fails a silent step", async () => {
  const f = fake();
  try {
    const id = start(f.home, plan([st("h", [], { who: { kind: "human" }, role: "human", check: { kind: "human", detail: "" } }), st("r", ["h"], { check: { kind: "review", detail: "" }, limits: { minutes: 5, attempts: 2 } })]));
    await tick(f.home, id, f.ports);
    assert.equal(op(f.home, id).steps[0]!.state, "running");
    assert.deepEqual((await tick(f.home, id, f.ports)).done, []);
    f.humanStates.set(f.made[0]!, "done");
    const next = await tick(f.home, id, f.ports);
    assert.deepEqual([next.done, next.started], [["h"], ["r"]], "the next step starts in the same tick");
    const w = report(f.home, f.made[1]!, true);
    let r = await tick(f.home, id, f.ports);
    assert.equal(op(f.home, id).steps[1]!.state, "checking");
    assert.deepEqual(r.done, []);
    writeReceipt(f.home, { task: f.made[1]!, action: "task.review", askedBy: human, ran: { kind: "review", target: "human" }, proof: { files: [], commands: [] }, effect: "review: pass", undo: "none", review: { checks: [], verdict: "pass", by: "human" } }, new Date(Date.now() + 5000));
    r = await tick(f.home, id, f.ports);
    assert.deepEqual(r.done, ["r"]);
    void w;
    // The time limit.
    const g = fake();
    const id2 = start(g.home, plan([st("a", [], { limits: { minutes: 5, attempts: 2 } })]));
    await tick(g.home, id2, g.ports);
    g.clock.at = new Date("2026-12-18T10:06:00Z");
    assert.deepEqual((await tick(g.home, id2, g.ports)).failed, ["a"]);
    rmSync(g.home, { recursive: true, force: true });
  } finally {
    rmSync(f.home, { recursive: true, force: true });
  }
});

test("a task that cannot be made fails its step and asks; the file check and tickAll", async () => {
  const f = fake();
  try {
    const id = start(f.home, plan([st("a", [], { check: { kind: "file", detail: "out/app.js" } })]));
    assert.deepEqual((await tickAll(f.home, f.ports))[id]!.started, ["a"]);
    const w = report(f.home, f.made[0]!, undefined);
    assert.deepEqual(checkStep(op(f.home, id).steps[0]!, w, [w], undefined, { fileExists: () => false, testCommands: () => [] }), { ok: false, reason: "the file out/app.js does not exist" });
    assert.deepEqual(checkStep(op(f.home, id).steps[0]!, w, [w], undefined, { fileExists: () => true, testCommands: () => [] }), { ok: true });
    const g = fake();
    g.ports.createTask = async () => ({ failed: "the policy asks for your yes" });
    const id2 = start(g.home, plan([st("a")]));
    const r = await tick(g.home, id2, g.ports);
    assert.deepEqual(r.failed, ["a"]);
    assert.equal(op(g.home, id2).pause?.code, "ZEN-PLAN-02");
    rmSync(g.home, { recursive: true, force: true });
  } finally {
    rmSync(f.home, { recursive: true, force: true });
  }
});
