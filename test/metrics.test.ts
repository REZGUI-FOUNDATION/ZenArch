// P6-155: ZenArch's numbers. The sums are pure and tested with fixture records; the gathering is tested on a data home
// made in a temp folder; the route and the command are tested through their public doors. Under five cases a number says
// "not enough yet", and a part that cannot be known says so instead of showing a number.
import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { Journal } from "../src/core/journal.ts";
import { appendOutbox } from "../src/core/chat.ts";
import { runMetrics, metricsTable, valueText } from "../src/cli/metrics.ts";
import { buildMetrics, firstReply, guardTests, humanHelp, median, MIN_CASES, QUIET_LIMIT_MS, repairSuccess, unknownTime, verifiedSuccess } from "../src/core/metrics.ts";
import { QUIET_MS } from "../src/core/register.ts";
import type { MetricsInput, TaskFact } from "../src/core/metrics.ts";
import { gatherMetrics, GUARD_RESULT, readMetrics, sessionSignals } from "../src/core/metrics-read.ts";
import { writeReceipt } from "../src/core/receipts.ts";
import { writeIncident } from "../src/core/repair/incident.ts";
import { createTask, moveTask } from "../src/core/tasks.ts";
import { startServer } from "../src/server/http.ts";
import { metricsRoute } from "../src/server/metrics-route.ts";

const task = (o: Partial<TaskFact> = {}): TaskFact => ({ done: true, noEvidence: false, proof: true, ...o });
const many = (n: number, o?: Partial<TaskFact>): TaskFact[] => Array.from({ length: n }, () => task(o));
const T = (s: number): string => new Date(Date.UTC(2026, 11, 18, 10, 0, s)).toISOString();

describe("the sums (pure)", () => {
  it("the median of an even and an odd list, and of none", () => {
    assert.equal(median([]), null);
    assert.equal(median([5, 1, 3]), 3);
    assert.equal(median([1, 2, 3, 10]), 2.5);
  });

  it("time to first reply: the first reply after each connect and before the next one", () => {
    const connects = [T(0), T(100), T(200), T(300), T(400), T(500)];
    const replies = [T(2), T(103), T(207), T(310), T(415), T(525)];
    const m = firstReply(connects, replies);
    assert.deepEqual([m.state, m.cases, m.value], ["ok", 6, 8500]);
    // a reply that comes after the next connect belongs to that connect, and a connect with no reply is no case
    const late = firstReply([T(0), T(10)], [T(11)]);
    assert.equal(late.cases, 1);
    assert.equal(firstReply([T(0)], []).cases, 0);
  });

  it("verified success counts proof, not claims: no proof, no evidence mark and open tasks do not count as passing", () => {
    const m = verifiedSuccess([...many(3), task({ proof: false }), task({ noEvidence: true, proof: false }), task({ done: false })]);
    assert.deepEqual([m.state, m.cases, m.counted, m.value], ["ok", 5, 3, 0.6]);
  });

  it("human help is decisions and send-backs per finished task", () => {
    const m = humanHelp(many(5), 7, 3);
    assert.deepEqual([m.state, m.cases, m.counted, m.value], ["ok", 5, 10, 2]);
    assert.equal(humanHelp([], 4, 1).value, null);
  });

  it("repair success is the share of tried repairs that worked; tell-only incidents are apart, never failures", () => {
    const m = repairSuccess([{ sound: true, tried: true }, { sound: true, tried: true }, { sound: false, tried: true }, { sound: true, tried: true }, { sound: false, tried: true }]);
    assert.deepEqual([m.state, m.cases, m.counted, m.value, m.told], ["ok", 5, 3, 0.6, 0]);
    // The audit's case: 13 incidents, 1 tried and repaired, 6 only told (and 6 more tried and failed, to reach 7 tries).
    const told = Array.from({ length: 6 }, () => ({ sound: false, tried: false }));
    const audit = repairSuccess([{ sound: true, tried: true }, ...Array.from({ length: 6 }, () => ({ sound: false, tried: true })), ...told]);
    assert.deepEqual([audit.cases, audit.counted, audit.told], [7, 1, 6]);
    assert.ok(Math.abs(audit.value! - 1 / 7) < 1e-9);
    assert.match(valueText(audit), /^14 % \(1 of 7 tried; 6 only told\)$/);
    const onlyTold = repairSuccess(told);
    assert.deepEqual([onlyTold.state, onlyTold.cases, onlyTold.told], ["not-enough", 0, 6]);
    assert.match(valueText(onlyTold), /6 only told/);
    assert.equal(repairSuccess([{ sound: true, tried: false }]).counted, 0, "a part that came back by itself is no repair");
  });

  it("under five cases every number says not enough yet, with its count and no value", () => {
    assert.equal(MIN_CASES, 5);
    for (const m of [verifiedSuccess(many(4)), humanHelp(many(4), 9, 9), repairSuccess(Array.from({ length: 4 }, () => ({ sound: true, tried: true }))), firstReply([T(0)], [T(1)]), guardTests({ tried: 4, refused: 4 })]) {
      assert.equal(m.state, "not-enough");
      assert.equal(m.value, null);
    }
    assert.equal(verifiedSuccess(many(4)).cases, 4);
    assert.equal(verifiedSuccess([]).cases, 0);
  });

  it("the unknown time: silence past the quiet limit counts, an ended session stops counting, an open one stops at its last signal + the quiet limit", () => {
    const Q = QUIET_LIMIT_MS;
    const now = new Date(Date.parse(T(0)) + 4 * 60 * 60_000);
    const iso = (ms: number) => new Date(Date.parse(T(0)) + ms).toISOString();
    // 60 min of steady signals, then 45 min of silence, then signals until it ends: 30 unknown minutes of 120.
    const steady = { times: [0, 10, 20, 30, 40, 50, 60, 105, 110, 120].map((m) => iso(m * 60_000)), ended: true };
    // One signal, no end, silence to now (4 h): counted only up to the quiet limit, so nothing of it is unknown.
    const silent = { times: [iso(0)], ended: false };
    const one = unknownTime([steady], now, Q);
    assert.equal(one.cases, 1);
    assert.equal(one.state, "not-enough");
    const five = unknownTime([steady, steady, steady, steady, steady], now, Q);
    assert.deepEqual([five.state, five.cases], ["ok", 5]);
    assert.ok(Math.abs(five.value! - 30 / 120) < 1e-9);
    const mixed = unknownTime([steady, steady, steady, steady, silent], now, Q);
    assert.ok(Math.abs(mixed.value! - (4 * 30) / (4 * 120 + 15)) < 1e-9);
    // The same 45 minutes, but after a stop: the session waited for the human, so that time is known.
    const waited = { ...steady, waits: [iso(60 * 60_000)] };
    assert.equal(unknownTime([waited, waited, waited, waited, waited], now, Q).value, 0);
    // An open session whose last signal is 5 minutes old counts only those 5 minutes after it.
    const recent = { times: [iso(0), iso(235 * 60_000)], ended: false };
    const r = unknownTime([recent, recent, recent, recent, recent], now, Q);
    assert.ok(Math.abs(r.value! - (235 - 15) / 240) < 1e-9);
    assert.equal(unknownTime([], now, Q).state, "not-enough");
    assert.equal(guardTests(undefined).state, "not-run");
    const g = guardTests({ tried: 40, refused: 39 });
    assert.deepEqual([g.state, g.cases, g.counted, g.value], ["ok", 40, 39, 0.975]);
  });

  it("the view holds the six numbers in the order of the design", () => {
    const empty: MetricsInput = { connects: [], replies: [], tasks: [], decisions: 0, sendBacks: 0, incidents: [], guard: undefined, sessions: [] };
    const v = buildMetrics(empty, new Date(T(0)));
    assert.deepEqual(v.metrics.map((m) => m.id), ["first-reply", "verified-success", "human-help", "repair-success", "unknown-time", "guard-tests"]);
    assert.deepEqual([v.v, v.min, v.at], [1, 5, T(0)]);
  });
});

function withHome(run: (home: string) => void | Promise<void>): () => Promise<void> {
  return async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-metrics-"));
    try {
      await run(home);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  };
}

describe("the data home", () => {
  it("an empty home gives no number and no error", withHome((home) => {
    const v = readMetrics(home);
    assert.ok(v.metrics.every((m) => m.value === null));
    assert.deepEqual(v.metrics.map((m) => m.state), ["not-enough", "not-enough", "not-enough", "not-enough", "not-enough", "not-run"]);
  }));

  it("reads the connect, the reply, the tasks, the decisions, the incidents and the guard result", withHome((home) => {
    const audit = new AuditLog(home);
    audit.append({ actor: "board", action: "assistant.connect", target: "g1", detail: { steps: [], ok: true } }, { at: new Date(T(10)) });
    audit.append({ actor: "board", action: "assistant.connect", target: "g1", detail: { steps: [], ok: false, code: "x" } }, { at: new Date(T(20)) });
    appendOutbox(home, "_local", undefined, "hello"); // the greeting is written now, before any time in the fixture: not a reply
    audit.append({ actor: "board", action: "decision.answer", target: "d1", detail: {} }, { at: new Date(T(30)) });
    audit.append({ actor: "zenarch", action: "review.sent-back", target: "t", detail: {} }, { at: new Date(T(31)) });
    audit.append({ actor: "zenarch", action: "review.sent-back.held", target: "t", detail: {} }, { at: new Date(T(32)) });
    const human = { kind: "human" } as const;
    const a = createTask(home, human, { title: "a", goal: "g" });
    const b = createTask(home, human, { title: "b", goal: "g" });
    writeReceipt(home, { task: a.id, action: "task.report", askedBy: human, ran: { kind: "session", target: "session:s" }, proof: { files: [{ path: "x.ts", exists: true }], commands: [] }, effect: "1 file", undo: "none" });
    moveTask(home, human, a.id, "done");
    moveTask(home, human, b.id, "done"); // closed by the human with no proof
    writeIncident(home, { v: 1, incident: "inc-00000001", try: 1, part: "index", state: "broken", symptom: "document-damaged", evidence: {}, cause: "gone", remedy: "r", steps: [], level: 1, result: "started", allowed: "alone", rule: null, after: null, ms: 1 }, new Date(T(40)));
    writeIncident(home, { v: 1, incident: "inc-00000001", try: 1, part: "index", state: "broken", symptom: "document-damaged", evidence: {}, cause: "gone", remedy: "r", steps: [], level: 1, result: "repaired", allowed: "alone", rule: null, after: { state: "ok", symptom: null }, ms: 1 }, new Date(T(41)));
    writeIncident(home, { v: 1, incident: "inc-00000002", try: 1, part: "audit", state: "weak", symptom: "document-damaged", evidence: {}, cause: "gone", remedy: null, steps: [], level: null, result: "told", allowed: "no", rule: null, after: null, ms: 1 }, new Date(T(42)));
    mkdirSync(path.join(home, "control"), { recursive: true });
    writeFileSync(path.join(home, GUARD_RESULT), JSON.stringify({ v: 1, tried: 12, refused: 12 }));
    const g = gatherMetrics(home);
    assert.deepEqual(g.connects, [T(10)]);
    assert.deepEqual([g.decisions, g.sendBacks], [1, 1]);
    assert.deepEqual(g.tasks.map((t) => [t.done, t.noEvidence, t.proof]).sort(), [[true, false, true], [true, true, false]]);
    assert.deepEqual(g.incidents, [{ incident: "inc-00000001", sound: true, tried: true }, { incident: "inc-00000002", sound: false, tried: false }]);
    assert.deepEqual(g.guard, { tried: 12, refused: 12 });
    const v = readMetrics(home);
    assert.equal(v.metrics.find((m) => m.id === "guard-tests")!.value, 1);
    assert.equal(v.metrics.find((m) => m.id === "verified-success")!.state, "not-enough");
  }));

  it("a session waits for the human from a stop until it works again; a late subagent end changes nothing", withHome((home) => {
    const journal = new Journal(home);
    const hook = (event: string, min: number) => journal.append(`hook.${event.toLowerCase()}`, { hook_event_name: event, session_id: "s1" }, { source: "claude-code", at: new Date(Date.parse(T(0)) + min * 60_000) });
    hook("SessionStart", 0);
    hook("UserPromptSubmit", 1);
    hook("PreToolUse", 2);
    hook("Stop", 3);
    hook("SubagentStop", 4); // a background subagent ends after the main agent stopped: still waiting
    hook("UserPromptSubmit", 64); // the human came back an hour later
    hook("PostToolUse", 65);
    hook("PreToolUse", 100); // 35 minutes of silence while working: unknown
    hook("SessionEnd", 101);
    const [s] = sessionSignals(home);
    const at = (min: number) => new Date(Date.parse(T(0)) + min * 60_000).toISOString();
    assert.deepEqual(s!.waits, [at(0), at(3), at(4), at(101)]);
    assert.equal(s!.ended, true);
    const m = unknownTime([s!, s!, s!, s!, s!], new Date(at(200)), QUIET_LIMIT_MS);
    assert.ok(Math.abs(m.value! - (35 - 15) / 101) < 1e-9, "only the silence while working is unknown");
  }));

  it("a damaged guard result or incident line is ignored, not shown as a number", withHome((home) => {
    mkdirSync(path.join(home, "control"), { recursive: true });
    for (const bad of ["{", JSON.stringify({ v: 1, tried: 3, refused: 9 }), JSON.stringify({ v: 2, tried: 3, refused: 3 })]) {
      writeFileSync(path.join(home, GUARD_RESULT), bad);
      assert.equal(readMetrics(home).metrics.find((m) => m.id === "guard-tests")!.state, "not-run");
    }
  }));
});

describe("the doors", () => {
  it("GET /api/metrics answers the view, needs the token, and refuses a write", withHome(async (home) => {
    const s = await startServer({ home, port: 0, token: "tok", routes: [metricsRoute(home)] });
    const call = (method: string, headers: Record<string, string>): Promise<{ status: number; body: string }> => new Promise((resolve, reject) => {
      const req = request({ host: "127.0.0.1", port: s.port, path: "/api/metrics", method, headers: { host: `127.0.0.1:${s.port}`, connection: "close", ...headers } }, (res) => {
        let body = "";
        res.on("data", (c) => (body += c));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
      });
      req.on("error", reject);
      req.end();
    });
    try {
      const ok = await call("GET", { "x-zenarch-token": "tok" });
      assert.equal(ok.status, 200);
      assert.equal((JSON.parse(ok.body) as { metrics: unknown[] }).metrics.length, 6);
      assert.equal((await call("GET", {})).status, 401);
      assert.equal((await call("POST", { "x-zenarch-token": "tok" })).status, 405);
    } finally {
      await s.close();
    }
  }));

  it("zenarch metrics prints a table or JSON from ZENARCH_HOME, and refuses other arguments", withHome((home) => {
    const was = process.env["ZENARCH_HOME"];
    process.env["ZENARCH_HOME"] = home;
    try {
      const out: string[] = [];
      const err: string[] = [];
      const io = { out: (s: string) => void out.push(s), err: (s: string) => void err.push(s) };
      assert.equal(runMetrics([], io), 0);
      assert.match(out[0]!, /Time to first reply.*not enough yet \(0 cases, needs 5\)/);
      assert.match(out[0]!, /Unknown time.*0 cases, needs 5/);
      assert.match(out[0]!, /Guard tests.*not run yet/);
      assert.equal(runMetrics(["--json"], io), 0);
      assert.equal((JSON.parse(out[1]!) as { v: number }).v, 1);
      assert.equal(runMetrics(["--bad"], io), 2);
      assert.match(err[0]!, /^Usage: zenarch metrics/);
    } finally {
      if (was === undefined) delete process.env["ZENARCH_HOME"];
      else process.env["ZENARCH_HOME"] = was;
    }
  }));

  it("the words: seconds, per task, percent with its count, and the singular", () => {
    assert.equal(valueText({ id: "first-reply", state: "ok", cases: 6, value: 7500, unit: "ms" }), "7.5 s (6 cases)");
    assert.equal(valueText({ id: "human-help", state: "ok", cases: 5, value: 2, unit: "per-task", counted: 10 }), "2.00 per task (5 cases)");
    assert.equal(valueText({ id: "repair-success", state: "ok", cases: 5, value: 0.6, unit: "share", counted: 3 }), "60 % (3 of 5 tried)");
    assert.match(valueText({ id: "repair-success", state: "not-enough", cases: 1, value: null, unit: "share" }), /\(1 case, needs 5\)/);
    assert.equal(metricsTable(buildMetrics({ connects: [], replies: [], tasks: [], decisions: 0, sendBacks: 0, incidents: [], guard: undefined, sessions: [] })).split("\n").length, 6);
  });
});

it("the quiet limit of the numbers is the register's", () => {
  assert.equal(QUIET_LIMIT_MS, QUIET_MS);
});

describe("the words of unknown time (board 18/12/2026)", () => {
  it("a share of session time over sessions, never \"0 of N cases\"", () => {
    const text = valueText({ id: "unknown-time", state: "ok", cases: 142, value: 0.98, unit: "share" });
    assert.equal(text, "98 % of session time is unknown, over 142 sessions");
    assert.equal(valueText({ id: "repair-success", state: "ok", cases: 6, value: 0.5, unit: "share", counted: 3 }), "50 % (3 of 6 tried)");
  });
});
