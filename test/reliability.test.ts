// P6-153: the reliability score from fixture tasks, delegations and receipts, and the pick for a role.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { appendRecord, readRecords } from "../src/core/control.ts";
import type { Delegation } from "../src/core/delegations.ts";
import { bestFor, doneTimes, MIN_FINISHED, reliabilityOf, sentBackTasks } from "../src/core/reliability.ts";
import type { Candidate, Reliability, ReliabilityInput } from "../src/core/reliability.ts";
import type { Receipt } from "../src/core/receipts.ts";
import type { Task } from "../src/core/tasks.ts";

const ZEN = { kind: "automation", id: "zenarch" } as const;
const tid = (n: number): string => `t-${n.toString(16).padStart(8, "0")}`;
const task = (n: number, lead: string, status: Task["status"] = "done", extra: Partial<Task> = {}): Task => ({ id: tid(n), title: `t${n}`, goal: "", status, archived: false, created: "2026-12-18T08:00:00.000Z", updated: "2026-12-18T09:00:00.000Z", createdBy: { kind: "human" }, assignee: { kind: "lead", agent: lead }, ...extra });
const del = (n: number, lead: string, extra: Partial<Delegation> = {}): Delegation => ({ task: tid(n), lead, via: "channel", started: "2026-12-18T08:00:00.000Z", ...extra });
const proof = { files: [{ path: "a.ts", exists: true }], commands: [], };
const receipt = (n: number, p = proof, review?: Receipt["review"]): Receipt => ({ id: `r-${n}`, task: tid(n), action: "task.report", askedBy: { kind: "agent" }, ran: { kind: "k", target: "t" }, proof: p, effect: "", undo: "none", at: "2026-12-18T09:00:00.000Z", ...(review === undefined ? {} : { review }) });
const none = { files: [], commands: [] };

function fixture(): ReliabilityInput {
  const a = "session:aaa";
  // Five done by "a": 3 verified, 1 proof-less claim, 1 failed review; one send-back; one stop.
  const tasks = [task(1, a), task(2, a), task(3, a), task(4, a), task(5, a), task(6, a, "doing")];
  const delegations = [1, 2, 3, 4, 5].map((n) => del(n, a, { ended: "2026-12-18T08:30:00.000Z", reason: "report" })).concat(del(7, a, { ended: "2026-12-18T08:20:00.000Z", reason: "gone" }));
  const receipts = [receipt(1), receipt(2), receipt(3), receipt(4, none), receipt(5), receipt(5, none, { checks: [], verdict: "fail" })];
  return { tasks, delegations, receipts, sentBack: [tid(5), tid(5)], doneAt: new Map([1, 2, 3, 4, 5].map((n) => [tid(n), new Date(Date.parse("2026-12-18T08:00:00.000Z") + (10 + n * 10) * 60_000).toISOString()] as [string, string])) };
}

describe("reliabilityOf (P6-153)", () => {
  it("counts verified, claimed only, send-backs, stops and the average time", () => {
    const r = reliabilityOf(["session:aaa"], fixture());
    assert.deepEqual(r, { finished: 6, verified: 3, claimedOnly: 2, sentBacks: 2, stops: 1, planSteps: 0, orchestratorDone: 0, avgMinutes: 40, scored: true });
  });

  it("is new, no score yet, under five finished tasks", () => {
    const f = fixture();
    const r = reliabilityOf(["session:aaa"], { ...f, tasks: f.tasks.slice(0, 2), delegations: f.delegations.slice(0, 2), sentBack: [] });
    assert.equal(r.finished, 2);
    assert.equal(r.scored, false);
    assert.ok(MIN_FINISHED === 5);
  });

  it("gives nothing to another agent, and a claim with no proof never counts as verified", () => {
    const f = fixture();
    assert.deepEqual(reliabilityOf(["session:zzz"], f), { finished: 0, verified: 0, claimedOnly: 0, sentBacks: 0, stops: 0, planSteps: 0, orchestratorDone: 0, scored: false });
    assert.equal(reliabilityOf(["session:aaa"], { ...f, receipts: [] }).verified, 0);
    const closed = reliabilityOf(["session:aaa"], { ...f, tasks: [task(1, "session:aaa", "done", { noEvidence: true })] });
    assert.equal(closed.claimedOnly, 1);
  });

  it("joins the rows of a role, and a task goes to the lead of its last delegation", () => {
    const f = fixture();
    const moved: ReliabilityInput = { ...f, delegations: [...f.delegations, del(1, "session:bbb", { started: "2026-12-18T08:40:00.000Z" })] };
    assert.equal(reliabilityOf(["session:aaa"], moved).verified, 2);
    assert.equal(reliabilityOf(["session:aaa", "session:bbb"], moved).verified, 3);
  });

  it("a done plan step counts once, with its proof; a done issue of an agent company is a claim, never verified", () => {
    const f = fixture();
    const b = "agent:co/b";
    const steps = [
      { agent: b, task: tid(20), proof: true }, // the runner's step: its task stays in review on the board
      { agent: b, task: tid(21), proof: false },
      { task: tid(1), proof: true }, // its task is done on the board: counted there already
      { agent: "session:other", proof: true },
    ];
    const r = reliabilityOf([b], { ...f, steps, orchestratorDone: new Map([[b, 4], ["agent:co/c", 9]]) });
    assert.deepEqual([r.verified, r.claimedOnly, r.planSteps, r.orchestratorDone, r.finished, r.scored], [1, 5, 2, 4, 6, true]);
    const a = reliabilityOf(["session:aaa"], { ...f, steps });
    assert.deepEqual([a.verified, a.planSteps], [3, 0], "the step of a done task is not counted twice");
    const owner = reliabilityOf(["session:aaa"], { ...f, tasks: [...f.tasks, task(30, "session:aaa", "review")], steps: [{ task: tid(30), proof: true }] });
    assert.deepEqual([owner.verified, owner.planSteps], [4, 1], "a step with no agent goes to the lead of its task");
  });

  it("reads done times and send-backs from the records", () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-rel-"));
    try {
      appendRecord(home, "tasks", { source: ZEN, op: "task.move", id: tid(1), data: { status: "done" } });
      appendRecord(home, "reviews", { source: ZEN, op: "review.sent-back", id: tid(1), data: {} });
      const records = readRecords(home, "tasks").records;
      assert.equal(doneTimes(records).has(tid(1)), true);
      assert.deepEqual(sentBackTasks(readRecords(home, "reviews").records), [tid(1)]);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
    assert.deepEqual(sentBackTasks([{ seq: 1, ts: "x", source: ZEN, op: "review.sent-back", id: tid(2) }, { seq: 2, ts: "x", source: ZEN, op: "other", id: tid(3) }] as never), [tid(2)]);
    assert.equal(doneTimes([{ seq: 1, ts: "t1", source: ZEN, op: "task.move", id: tid(2), data: { status: "doing" } }, { seq: 2, ts: "t2", source: ZEN, op: "task.move", id: tid(2), data: { status: "done" } }] as never).get(tid(2)), "t2");
  });
});

const R = (finished: number, verified: number, extra: Partial<Reliability> = {}): Reliability => ({ finished, verified, claimedOnly: finished - verified, sentBacks: 0, stops: 0, planSteps: 0, orchestratorDone: 0, scored: finished >= 5, ...extra });
const cand = (id: string, reliability: Reliability, extra: Partial<Candidate> = {}): Candidate => ({ id, role: "build", kind: "company-agent", heartbeat: "live", ended: false, mayLead: false, free: true, reliability, ...extra });

describe("bestFor (P6-153, used by the plan P7-090)", () => {
  it("prefers a scored agent with the higher verified share, over a new one", () => {
    const rows = [cand("agent:c/new", R(2, 2)), cand("agent:c/b", R(10, 6)), cand("agent:c/a", R(10, 9))];
    assert.equal(bestFor("build", rows)?.id, "agent:c/a");
  });

  it("breaks a tie by fewer send-backs, then a free slot, then the id", () => {
    const rows = [cand("agent:c/z", R(10, 8)), cand("agent:c/y", R(10, 8), { free: false }), cand("agent:c/x", R(10, 8, { sentBacks: 3 }))];
    assert.equal(bestFor("build", rows)?.id, "agent:c/z");
    assert.equal(bestFor("build", [cand("agent:c/y", R(10, 8), { free: false }), cand("agent:c/z", R(10, 8))])?.id, "agent:c/z");
    assert.equal(bestFor("build", [cand("agent:c/b", R(10, 8)), cand("agent:c/a", R(10, 8))])?.id, "agent:c/a");
  });

  it("skips gone, ended and bot rows, a session with no mark, and another role", () => {
    const rows = [
      cand("agent:c/gone", R(10, 10), { heartbeat: "gone" }),
      cand("agent:c/unknown", R(10, 10), { heartbeat: "unknown" }),
      cand("agent:c/ended", R(10, 10), { ended: true }),
      cand("bot:x", R(10, 10), { kind: "bot" }),
      cand("session:s1", R(10, 10), { kind: "session", mayLead: false }),
      cand("agent:c/test", R(10, 10), { role: "test" }),
    ];
    assert.equal(bestFor("build", rows), undefined);
    assert.equal(bestFor("Build", [...rows, (({ role: _r, ...rest }) => rest)(cand("session:s2", R(0, 0), { kind: "session", mayLead: true }))])?.id, "session:s2");
  });
});

describe("recordLines (the Agents tab words, P6-153)", () => {
  it("says new under five tasks, and otherwise gives each fact with its count, in both languages", async () => {
    const { recordLines } = await import("../ui/src/lib/record-lines.ts");
    const { translate } = await import("../ui/src/lib/i18n.ts");
    for (const lang of ["en", "ar"] as const) {
      const t = (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) => translate(lang, k, v);
      assert.equal(recordLines(R(2, 2), t, lang).length, 1);
      assert.match(recordLines(R(2, 2), t, lang)[0]!, /2/);
      const lines = recordLines(R(10, 8, { sentBacks: 1, stops: 2, avgMinutes: 14 }), t, lang);
      assert.equal(lines.length, 6);
      assert.ok(lines.every((l) => !l.includes("{") && /\d/.test(l)), "no gap in a sentence, a number in each fact");
    }
  });
});
