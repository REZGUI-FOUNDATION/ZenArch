// P7-098, milestone M7-F: a goal goes to a report through the real route, the real service, the real runner and the
// real ports (requestAction, audit). Only the model's reply and the agents' work are faked. No timers: every tick is
// driven by the test, so the run is steady.
import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { auditBetween } from "../src/core/audit-read.ts";
import { activeDelegation, endDelegation, startDelegation } from "../src/core/delegations.ts";
import { setLeadCap } from "../src/core/limits.ts";
import { realPorts } from "../src/core/operation-ports.ts";
import { tickAll } from "../src/core/operation-runner.ts";
import type { RunnerPorts } from "../src/core/operation-runner.ts";
import { readOperations } from "../src/core/operations.ts";
import type { Operation } from "../src/core/operations.ts";
import { readReceipts, writeReceipt } from "../src/core/receipts.ts";
import { bestFor } from "../src/core/reliability.ts";
import type { Candidate, Reliability } from "../src/core/reliability.ts";
import { HANDLERS } from "../src/core/request-action.ts";
import { startServer } from "../src/server/http.ts";
import { planRoute } from "../src/server/plan-route.ts";

const HUMAN = { kind: "human" } as const;
const step = (id: string, title: string, role: string, after: string[], check: { kind: string; detail: string }, extra: Record<string, unknown> = {}) => ({ id, title, role, after, check, ...extra });
// design -> (api, screen side by side) -> review. Every step is `any`, so the pick of the agent is exercised too.
const PLAN = {
  goal: "a tiny tracker",
  steps: [
    step("s1", "write the design note", "design", [], { kind: "file", detail: "docs/design.md" }),
    step("s2", "build the api", "build", ["s1"], { kind: "tests", detail: "" }),
    step("s3", "build the screen", "build", ["s1"], { kind: "tests", detail: "" }),
    step("s4", "review the whole", "review", ["s2", "s3"], { kind: "tests", detail: "" }),
  ],
};

const rel = (verified: number, finished: number, sentBacks = 0): Reliability => ({ finished, verified, claimedOnly: finished - verified, sentBacks, stops: 0, planSteps: 0, orchestratorDone: 0, scored: finished >= 5 });
const row = (id: string, reliability: Reliability): Candidate => ({ id, kind: "session", heartbeat: "live", ended: false, mayLead: true, free: true, reliability });
// Two candidates of different reliability, the weaker one listed first.
const CANDIDATES = [row("session:weak", rel(5, 10, 3)), row("session:strong", rel(9, 10))];
const pickAgent: RunnerPorts["pickAgent"] = (s) => bestFor(s.role ?? "other", CANDIDATES)?.id;

async function setup(answer: string, cap = 2) {
  const home = mkdtempSync(path.join(tmpdir(), "zen-plane2e-"));
  setLeadCap(home, HUMAN, cap);
  const kicks = { n: 0 };
  const s = await startServer({ home, port: 0, token: "tok", routes: [planRoute(home, { register: () => [{ id: "session:strong", name: "Strong", mayLead: true }], kick: () => void kicks.n++, complete: () => async () => answer })] });
  const call = (method: string, p: string, body?: unknown): Promise<{ status: number; text: string; lines: Record<string, unknown>[] }> => new Promise((resolve) => {
    const headers = { host: `127.0.0.1:${s.port}`, "x-zenarch-token": "tok", "content-type": "application/json", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin" };
    const req = request({ host: "127.0.0.1", port: s.port, path: p, method, headers }, (res) => {
      let t = "";
      res.on("data", (c: Buffer) => (t += c.toString("utf8")));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text: t, lines: t.split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l) as Record<string, unknown>) }));
    });
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
  // The fake agents: a handoff starts a delegation to a fake session, and nothing else (no real launch).
  const handed: string[] = [];
  const handlers = { ...HANDLERS, "task.handoff": (h: string, a: { target: string }, now: Date) => {
    handed.push(a.target);
    startDelegation(h, HUMAN, { task: a.target, lead: `session:fake-${handed.length}`, via: "launch" }, now);
    return { task: a.target };
  } };
  const ports = realPorts(home, { ctx: { handlers }, pickAgent });
  const op = (id: string): Operation => readOperations(home).operations.find((o) => o.id === id)!;
  /** One manual round of the runner. */
  const round = () => tickAll(home, ports);
  /** A fake agent reports its task: with a test run (`tests` true or false) or without one (`undefined`); `files` is the proof of a file. A report that will be sent back (`ends` false) keeps its lead; any other ends it, as a real report does. */
  const report = (task: string, tests: boolean | undefined, files: string[] = ["app.js"], ends = true) => {
    if (ends && activeDelegation(home, task) !== undefined) endDelegation(home, HUMAN, task, "report");
    return writeReceipt(home, { task, action: "task.report", askedBy: { kind: "agent", id: "fake" }, ran: { kind: "report", target: task }, claim: { summary: "done" }, proof: { files: files.map((f) => ({ path: f, exists: true })), commands: tests === undefined ? [] : [{ command: "npm test", ok: tests }] }, effect: "edited", undo: "none" });
  };
  const actions = (): string[] => auditBetween(home, new Date(Date.now() - 3600_000), new Date(Date.now() + 3600_000)).map((e) => e.action);
  return { home, kicks, call, ports, handed, op, round, report, actions, close: async () => { await s.close(); rmSync(home, { recursive: true, force: true }); } };
}
const json = (r: { text: string }) => JSON.parse(r.text) as Record<string, any>;
const taskOf = (o: Operation, id: string): string => o.steps.find((s) => s.id === id)!.task!;

test("a goal goes to a report: ask, accept, side-by-side steps handed off, one send-back, done with its report", async () => {
  const t = await setup(JSON.stringify(PLAN));
  try {
    // 1. The goal: the stream says it is asking, then gives the plan in stages; nothing runs before the person accepts.
    const made = await t.call("POST", "/api/plan", { goal: "build me a tiny tracker" });
    assert.equal(made.status, 200);
    assert.deepEqual(made.lines[0], { step: "asking" });
    const last = made.lines.at(-1)!;
    assert.deepEqual(last["stages"], [["s1"], ["s2", "s3"], ["s4"]]);
    assert.deepEqual([last["mode"], last["accepted"]], ["normal", false]);
    const id = last["planId"] as string;
    assert.equal(t.op(id).state, "proposed");
    assert.deepEqual((await t.round())[id], undefined, "a proposal is not ticked");
    assert.equal(t.handed.length, 0);

    // 2. Accept (normal mode): the first tick makes and hands off s1 only (s2, s3 need it).
    assert.equal((await t.call("POST", "/api/plan/accept", { planId: id })).status, 200);
    assert.ok(t.kicks.n >= 2);
    assert.deepEqual((await t.round())[id]!.started, ["s1"]);
    assert.equal(t.handed.length, 1);
    assert.equal(t.op(id).steps[0]!.agent, "session:strong", "who: any went to the better agent");

    // 3. s1 reports with its file; s2 and s3 start together in the same tick.
    t.report(taskOf(t.op(id), "s1"), undefined, ["docs/design.md"]);
    let r = (await t.round())[id]!;
    assert.deepEqual([r.done, r.started], [["s1"], ["s2", "s3"]]);
    assert.equal(t.handed.length, 3);
    assert.equal(t.op(id).steps[3]!.state, "waiting");
    // s2 reports without a test run: sent back once, with the reason; s3 passes.
    const [t2, t3] = [taskOf(t.op(id), "s2"), taskOf(t.op(id), "s3")];
    t.report(t2, undefined, ["app.js"], false);
    t.report(t3, true);
    r = (await t.round())[id]!;
    assert.deepEqual([r.sentBack, r.done], [["s2"], ["s3"]]);
    const s2 = t.op(id).steps[1]!;
    assert.deepEqual([s2.state, s2.attempt], ["running", 2]);
    assert.match(s2.sentBack ?? "", /no test run/);
    assert.equal(t.op(id).steps[3]!.state, "waiting", "s4 waits for s2");
    // The same old report is not checked twice; the new one passes.
    assert.deepEqual((await t.round())[id]!.sentBack, []);
    t.report(t2, true);
    r = (await t.round())[id]!;
    assert.deepEqual([r.done, r.started], [["s2"], ["s4"]]);
    t.report(taskOf(t.op(id), "s4"), true);
    r = (await t.round())[id]!;
    assert.deepEqual([r.done, r.finished], [["s4"], true]);

    // 4. Done, with the report; the board's own GET shows the same.
    const view = json(await t.call("GET", `/api/plans/${id}`))["plan"];
    assert.equal(view.state, "done");
    assert.deepEqual(view.steps.map((s: { state: string }) => s.state), ["done", "done", "done", "done"]);
    assert.equal(view.steps[1].attempt, 2);
    for (const [sid, title] of [["s1", "write the design note"], ["s2", "build the api"], ["s3", "build the screen"], ["s4", "review the whole"]]) {
      assert.match(view.report, new RegExp(`\\| ${sid} \\| ${title} \\| done \\| session:strong \\| r-[0-9a-f]{8} \\|`), `report names ${sid}`);
    }
    assert.match(view.report, /State: done\. Goal: a tiny tracker/);
    assert.equal(json(await t.call("GET", "/api/plans"))["plans"][0].report, view.report);
    assert.equal(readReceipts(t.home).receipts.filter((x) => x.action === "task.report").length, 5);

    // Every step went out through requestAction and the audit log, and the person's writes are audited too.
    const actions = t.actions();
    assert.equal(actions.filter((a) => a === "action.allow").length >= 8, true, "a task.create and a task.handoff for each of the four steps");
    for (const a of ["plan.create", "plan.accept", "op.step.start", "op.step.check", "op.step.sendback", "op.step.done"]) assert.ok(actions.includes(a), `${a} in ${[...new Set(actions)].join(",")}`);
    assert.equal(t.handed.length, 4);
  } finally {
    await t.close();
  }
});

test("a step that fails its check twice pauses the plan with ZEN-PLAN-02; the person's fail ends the step's chance, stop ends the plan", async () => {
  const plan = { goal: "g", steps: [step("a", "do a", "build", [], { kind: "human", detail: "look at it" }), step("b", "do b", "build", ["a"], { kind: "tests", detail: "" })] };
  const t = await setup(JSON.stringify(plan), 1);
  try {
    const id = (await t.call("POST", "/api/plan", { goal: "g", godmode: false })).lines.at(-1)!["planId"] as string;
    await t.call("POST", "/api/plan/accept", { planId: id });
    await t.round();
    const task = taskOf(t.op(id), "a");
    // Round one: the agent reports; the person's check waits for the person, who says fail: sent back once.
    t.report(task, true, ["app.js"], false);
    await t.round();
    assert.equal(t.op(id).steps[0]!.state, "checking");
    assert.equal((await t.call("POST", "/api/plan/answer", { planId: id, step: "a", answer: "fail", reason: "the buttons overlap" })).status, 200);
    let r = (await t.round())[id]!;
    assert.deepEqual(r.sentBack, ["a"]);
    assert.equal(t.op(id).steps[0]!.sentBack, "the buttons overlap");
    // Round two: reports again, fails again: the step stops, the plan pauses and asks.
    t.report(task, true);
    await t.round();
    await t.call("POST", "/api/plan/answer", { planId: id, step: "a", answer: "fail" });
    r = (await t.round())[id]!;
    assert.deepEqual([r.failed, r.paused], [["a"], "ZEN-PLAN-02"]);
    const paused = json(await t.call("GET", `/api/plans/${id}`))["plan"];
    assert.deepEqual([paused.state, paused.pause.code, paused.pause.step], ["paused", "ZEN-PLAN-02", "a"]);
    assert.equal(paused.report, undefined, "no report while it waits");
    assert.deepEqual((await t.round())[id], undefined, "nothing runs while it waits");
    assert.equal(t.op(id).steps[1]!.state, "waiting");
    // `fail` is the verdict of a human check: a failed step is not judged again.
    assert.equal((await t.call("POST", "/api/plan/answer", { planId: id, step: "a", answer: "fail" })).status, 409);
    // The person ends the plan: nothing was done, so it is stopped and carries its report.
    const stop = await t.call("POST", "/api/plan/stop", { planId: id });
    assert.equal(stop.status, 200);
    const ended = json(stop)["plan"];
    assert.equal(ended.state, "stopped");
    assert.match(ended.report, /\| a \| do a \| failed \|/);
    assert.match(ended.report, /\| b \| do b \| waiting \|/);
    assert.ok(t.actions().includes("op.step.failed") && t.actions().includes("plan.stop"));
  } finally {
    await t.close();
  }
});

test("who: any goes to the more reliable of two candidates, whatever the order", async () => {
  const plan = { goal: "g", steps: [step("a", "do a", "build", [], { kind: "tests", detail: "" })] };
  for (const rows of [CANDIDATES, [...CANDIDATES].reverse()]) {
    const t = await setup(JSON.stringify(plan), 1);
    try {
      const id = (await t.call("POST", "/api/plan", { goal: "g" })).lines.at(-1)!["planId"] as string;
      await t.call("POST", "/api/plan/accept", { planId: id });
      const ports: RunnerPorts = { ...t.ports, pickAgent: (s) => bestFor(s.role ?? "other", rows)?.id };
      assert.deepEqual((await tickAll(t.home, ports))[id]!.started, ["a"]);
      assert.equal(t.op(id).steps[0]!.agent, "session:strong");
      // With the strong one gone, the weak one is still better than none.
      assert.equal(bestFor("build", rows.filter((c) => c.id !== "session:strong"))?.id, "session:weak");
    } finally {
      await t.close();
    }
  }
});
