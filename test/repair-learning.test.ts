// Task P6-100: what ZenArch learns from its repairs, and above all the limits that learning cannot move.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { checkEnvelope } from "../src/core/actions.ts";
import { halt } from "../src/core/halt.ts";
import { savePolicy } from "../src/core/policy-store.ts";
import { Health } from "../src/core/repair/check.ts";
import type { Check } from "../src/core/repair/check.ts";
import { checkContext } from "../src/core/repair/checks.ts";
import { RepairEngine } from "../src/core/repair/engine.ts";
import { DEMOTE_AFTER, inARow, inOrder, learn, MAX_AGE_DAYS, promotable, promote, PROMOTE_AFTER, proposed, refuse, score, stateOf, undo } from "../src/core/repair/learning.ts";
import type { Lesson, Now } from "../src/core/repair/learning.ts";
import { answerLesson, LESSONS_DOC, lessonsView, majorOf, recordOutcome } from "../src/core/repair/lessons.ts";
import { decideRepair, REPAIR_SOURCE, STEPS } from "../src/core/repair/levels.ts";
import type { Remedy } from "../src/core/repair/remedies.ts";
import { SharedRepairs } from "../src/core/repair/shared-load.ts";
import { IncidentHistory } from "../src/core/repair/history.ts";
import { fixedDeny } from "../src/sensors/deny-list.mjs";
import { WRITE_PATHS } from "../src/server/guard.ts";
import { healthRoute, REPAIR_LESSON_PATH } from "../src/server/health-route.ts";
import { startServer } from "../src/server/http.ts";

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const fresh = () => {
  const home = mkdtempSync(path.join(tmpdir(), "zenarch-learning-"));
  dirs.push(home);
  return home;
};
const HUMAN = { kind: "human" } as const;
const T0 = Date.parse("2026-12-01T10:00:00Z");
const day = (n: number, version = "1"): Now => ({ at: new Date(T0 + n * 86_400_000), version });
const OUTSIDE = ["sensors.restore"];
const INSIDE = ["index.remove"];
/** Results, one a day from day 0: `+` is a success, `-` a failure. */
const after_ = (results: string, steps = OUTSIDE, start?: Lesson): Lesson => [...results].reduce<Lesson | undefined>((l, r, i) => learn(l, steps, r === "+", day(i)), start)!;

describe("learning, the pure rules (P6-100)", () => {
  it("a promotion is proposed after five successes in a row, not after four, and a failure starts the count again", () => {
    assert.equal(PROMOTE_AFTER, 5);
    assert.equal(proposed(after_("++++"), OUTSIDE, day(5), false), false);
    assert.equal(proposed(after_("+++++"), OUTSIDE, day(5), false), true);
    assert.equal(proposed(after_("++++-+"), OUTSIDE, day(6), false), false);
    assert.equal(proposed(after_("-+++++"), OUTSIDE, day(6), false), true);
  });

  it("nothing is promoted without the human's yes, and nothing is proposed where nobody asks", () => {
    const l = after_("++++++++");
    assert.equal(stateOf(l, OUTSIDE, day(8)), "none");
    assert.equal(proposed(l, OUTSIDE, day(8), true), false, "level 3 runs alone already");
    assert.equal(proposed(after_("++++++++", INSIDE), INSIDE, day(8), false), false, "level 2 runs alone already");
    assert.equal(promote(after_("++++"), OUTSIDE, day(5), false), undefined);
    assert.equal(stateOf(promote(l, OUTSIDE, day(8), false), OUTSIDE, day(8)), "promoted");
  });

  it("a step that always asks, a step nobody knows and level 4 are never promoted, also when the stored lesson says so", () => {
    for (const steps of [...Object.keys(STEPS).filter((s) => STEPS[s]!.asks === true).map((s) => [s]), ["log.delete"], ["sensors.restore", "sensors.install"], []]) {
      assert.equal(promotable(steps), false, steps.join());
      const l = { ...after_("+++++", steps), state: "promoted", version: "1" } as Lesson;
      assert.equal(proposed({ ...l, state: "none" }, steps, day(5), false), false);
      assert.equal(stateOf(l, steps, day(5)), "none");
    }
    assert.equal(promotable(["adapter.retry"]), false, "level 0 needs no permission");
  });

  it("two failures in a row put a remedy back to asks, promoted or not; one does not; time does not lift it", () => {
    assert.equal(DEMOTE_AFTER, 2);
    assert.equal(stateOf(after_("+++-", INSIDE), INSIDE, day(4)), "none");
    assert.equal(stateOf(after_("+-+-", INSIDE), INSIDE, day(4)), "none");
    const down = after_("+--", INSIDE);
    assert.equal(stateOf(down, INSIDE, day(3)), "demoted");
    assert.equal(stateOf(down, INSIDE, day(3000, "9")), "demoted", "until the human looks");
    const up = promote(after_("+++++"), OUTSIDE, day(5), false)!;
    assert.equal(stateOf(learn(learn(up, OUTSIDE, false, day(6)), OUTSIDE, false, day(7)), OUTSIDE, day(7)), "demoted");
    assert.equal(stateOf(after_("----", ["adapter.retry"]), ["adapter.retry"], day(4)), "none", "level 0 only looks");
  });

  it("a demoted remedy can earn its way back, also only by a yes; its undo goes back to asks", () => {
    const l = after_("--+++++", INSIDE);
    assert.equal(stateOf(l, INSIDE, day(7)), "demoted");
    assert.equal(proposed(l, INSIDE, day(7), false), true);
    const up = promote(l, INSIDE, day(7), false)!;
    assert.equal(stateOf(up, INSIDE, day(7)), "promoted");
    assert.equal(stateOf(undo(up, day(8)), INSIDE, day(8)), "demoted");
  });

  it("ageing: an old result weighs less and then nothing; a promotion ends with its last success and with a new major version", () => {
    assert.ok(score(after_("+"), OUTSIDE, day(0)) > score(after_("+"), OUTSIDE, day(60)));
    assert.equal(score(after_("+"), OUTSIDE, day(MAX_AGE_DAYS)), 0.5);
    const l = after_("+++++");
    assert.equal(proposed(l, OUTSIDE, day(5, "2"), false), false);
    const up = promote(l, OUTSIDE, day(5), false)!;
    assert.equal(stateOf(up, OUTSIDE, day(MAX_AGE_DAYS)), "promoted");
    assert.equal(stateOf(up, OUTSIDE, day(MAX_AGE_DAYS + 5)), "none");
    assert.equal(stateOf(up, OUTSIDE, day(5, "2")), "none");
    assert.deepEqual([majorOf("0.1.7"), majorOf("0.2.0"), majorOf("1.4.2"), majorOf("2.0.0-beta")], ["0.1", "0.2", "1", "2"]);
  });

  it("other steps are another cure: the results and the promotion do not pass to them", () => {
    const up = promote(after_("+++++"), OUTSIDE, day(5), false)!;
    assert.equal(stateOf(up, ["index.remove", "sensors.restore"], day(5)), "none");
    assert.equal(score(up, INSIDE, day(5)), 0.5);
    assert.equal(learn(up, INSIDE, true, day(6)).outcomes.length, 1);
  });

  it("an undo and a no start the count again; an undo with nothing to undo changes nothing", () => {
    const up = promote(after_("+++++"), OUTSIDE, day(5), false)!;
    const back = undo(up, day(6))!;
    assert.deepEqual([stateOf(back, OUTSIDE, day(6)), inARow(back, true, day(6)), proposed(back, OUTSIDE, day(6), false)], ["none", 0, false]);
    assert.equal(undo(back, day(7)), undefined);
    assert.equal(proposed(refuse(after_("+++++"), day(5)), OUTSIDE, day(5), false), false);
    assert.equal(stateOf(undo(after_("--", INSIDE), day(3)), INSIDE, day(3)), "none", "the human looked");
  });

  it("a cure that does not last is one success, not many", () => {
    let l: Lesson | undefined;
    for (let i = 0; i < 9; i++) l = learn(l, OUTSIDE, true, { at: new Date(T0 + i * 60_000), version: "1" });
    assert.equal(l!.outcomes.length, 1);
  });

  it("the order: better first, one lucky try does not win, and no remedy passes one of another level", () => {
    const r = (id: string, steps: string[]) => ({ id, steps });
    const list = [r("a", ["index.remove"]), r("out", ["sensors.restore"]), r("b", ["document.own"]), r("tell", [])];
    const ids = (scores: Record<string, number>) => inOrder(list, (x) => scores[x.id] ?? 0.5).map((x) => x.id);
    assert.deepEqual(ids({}), ["a", "out", "b", "tell"], "no lesson, no change");
    assert.deepEqual(ids({ b: 0.9 }), ["b", "out", "a", "tell"]);
    assert.deepEqual(ids({ out: 1, tell: 1 }), ["a", "out", "b", "tell"]);
    assert.ok(score(after_("+", INSIDE), INSIDE, day(1)) < score(after_("++++++++", INSIDE), INSIDE, day(8)));
  });
});

const R: Remedy = { id: "put-back", symptom: "sensors-missing", cause: "entries-removed", steps: OUTSIDE };
const at = (n: number) => day(n).at;
const decide = (home: string, r: Remedy, source: object = REPAIR_SOURCE, n = 6) => {
  const e = checkEnvelope({ kind: "repair.run", target: "sensors", params: { remedy: r.id, steps: r.steps, symptom: r.symptom }, source });
  assert.ok(!("error" in e));
  return decideRepair(home, e, at(n));
};
const audit = (home: string) => readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");

describe("learning, at the decision (P6-100)", () => {
  const taught = (r: Remedy = R, results = "+++++") => {
    const home = fresh();
    [...results].forEach((x, i) => recordOutcome(home, r.symptom, r, x === "+", at(i)));
    return home;
  };

  it("a promotion needs the yes of the human and the godmode switch; agents and automations cannot give it", () => {
    const home = taught();
    assert.equal(decide(home, R).decision, "ask");
    for (const source of [{ kind: "agent", id: "a" }, REPAIR_SOURCE, { kind: "device", id: "d" }] as const) assert.throws(() => answerLesson(home, source, R, "promote", false, at(5)), /only the human/);
    answerLesson(home, HUMAN, R, "promote", false, at(5));
    assert.deepEqual([decide(home, R).decision, decide(home, R).rule], ["allow", "repair-lesson"]);
    savePolicy(home, HUMAN, { godmode: false });
    assert.equal(decide(home, R).decision, "ask", "never without the godmode switch");
    savePolicy(home, HUMAN, { godmode: true });
    assert.equal(decide(home, { ...R, symptom: "sensors-moved" }).decision, "ask", "only for this symptom");
    halt(home, HUMAN);
    assert.equal(decide(home, R).decision, "deny", "the stop wins");
    answerLesson(home, HUMAN, R, "undo", false);
    assert.match(audit(home), /"op":"promote"[^]*"op":"undo"/);
  });

  it("the file cannot lift a floor: a step that always asks and level 4 stay as they are", () => {
    const home = fresh();
    mkdirSync(path.join(home, "control"));
    const raised = (steps: string[]): object => ({ steps, state: "promoted", from: "none", version: majorOf("0.1.0"), outcomes: [{ at: at(5).toISOString(), ok: true, version: majorOf("0.1.0") }] });
    for (const [steps, want] of [[["sensors.install"], "ask"], [["document.restore"], "ask"], [["log.delete"], "deny"]] as const) {
      writeFileSync(path.join(home, "control", `${LESSONS_DOC}.json`), JSON.stringify({ v: 1, lessons: { "sensors-missing/put-back": raised([...steps]) } }));
      assert.equal(decide(home, { ...R, steps: [...steps] }).decision, want, steps[0]);
    }
  });

  it("two failures make a level 2 repair ask; the human can still run it; a damaged file falls back to the core table", () => {
    const r: Remedy = { id: "rebuild", symptom: "index-unreadable", cause: "c", steps: INSIDE };
    const home = taught(r, "--");
    assert.deepEqual([decide(home, r).decision, decide(home, r).rule, decide(home, r, HUMAN).decision], ["ask", "repair-lesson", "allow"]);
    assert.match(audit(home), /"actor":"automation:repair"[^\n]*"op":"demote"|"op":"demote"[^\n]*"actor":"automation:repair"/);
    halt(home, HUMAN);
    assert.throws(() => answerLesson(home, HUMAN, r, "undo", false), /stopped/, "it would let more run alone");
    const other = taught(R);
    writeFileSync(path.join(other, "control", `${LESSONS_DOC}.json`), "{");
    assert.equal(decide(other, R).decision, "ask");
    assert.deepEqual(lessonsView(other, [R], false, at(6)), []);
    recordOutcome(other, R.symptom, R, true, at(6));
    assert.equal(readFileSync(path.join(other, "control", `${LESSONS_DOC}.json`), "utf8"), "{", "never written over");
  });

  it("an agent cannot write the lessons (D2) or call the route (D3)", () => {
    const deny = (tool: string, input: object) => fixedDeny({ source: "agent", tool, input, cwd: "/w", home: "/u", data: "/u/.zenarch" } as never)?.id;
    assert.equal(deny("Write", { file_path: `/u/.zenarch/control/${LESSONS_DOC}.json`, content: "{}" }), "D2");
    assert.equal(deny("Bash", { command: `curl -X POST http://127.0.0.1:3700${REPAIR_LESSON_PATH}` }), "D3");
    assert.ok(WRITE_PATHS.includes(REPAIR_LESSON_PATH));
  });
});

describe("learning, in the engine and on the route (P6-100)", () => {
  const symptom = "sensors-missing" as const;
  function world(remedies: Remedy[], cures: (step: string) => boolean) {
    const home = fresh();
    const w = { broken: true, now: at(0), ran: [] as string[] };
    const ctx = checkContext(home, { settingsFile: path.join(home, "none.json"), now: () => w.now, freeBytes: async () => 1e12 });
    const none: Check = () => [];
    const sensors: Check = () => [w.broken ? { part: "sensors", state: "broken", symptom, evidence: {} } : { part: "sensors", state: "ok", evidence: {} }];
    const health = new Health(ctx, { disk: none, audit: none, control: none, index: none, plugin: none, adapter: none, sensors });
    const step = (name: string) => () => (w.ran.push(name), cures(name) && (w.broken = false), () => undefined);
    const engine = new RepairEngine(ctx, health, { confirmMs: 0, remedies, steps: { "index.remove": step("index.remove"), "document.own": step("document.own"), "sensors.restore": step("sensors.restore") } });
    const fault = async (n: number) => { w.broken = true; w.ran.length = 0; w.now = at(n); await engine.retry("sensors", HUMAN); };
    return { home, w, engine, fault };
  }

  it("the remedy that worked before comes first the next time; one that failed twice then asks", async () => {
    const t = world([{ id: "first", symptom, cause: "c", steps: ["index.remove"] }, { id: "second", symptom, cause: "c", steps: ["document.own"] }], (s) => s === "document.own");
    await t.fault(0);
    assert.deepEqual(t.w.ran, ["index.remove", "document.own"]);
    await t.fault(1);
    assert.deepEqual(t.w.ran, ["document.own"]);
    const bad = world([{ id: "only", symptom, cause: "c", steps: ["index.remove"] }], () => false);
    await bad.fault(0);
    await bad.fault(1);
    assert.equal(bad.engine.state()[0]!.repair, "set-aside");
    await bad.fault(2);
    assert.deepEqual([bad.w.ran, bad.engine.state()[0]!.repair], [[], "waiting"]);
  });

  it("five yeses that worked make a proposal; one more yes lets this repair run alone; one click takes it back", async () => {
    const t = world([R], () => true);
    const s = await startServer({ home: t.home, port: 0, token: "tok", routes: [healthRoute(t.home, t.engine, new IncidentHistory(t.home), new SharedRepairs(t.home, { repairs: [], problems: [] }), () => t.w.now)] });
    const origin = `http://127.0.0.1:${s.port}`;
    const post = async (body: object) => {
      const res = await fetch(origin + REPAIR_LESSON_PATH, { method: "POST", headers: { "x-zenarch-token": "tok", origin, "sec-fetch-site": "same-origin", "content-type": "application/json" }, body: JSON.stringify(body) });
      return { status: res.status, lesson: ((await res.json()) as { health?: { lessons: Record<string, unknown>[] } }).health?.lessons[0] };
    };
    const lesson = { symptom, remedy: "put-back" };
    try {
      for (let i = 0; i < 5; i++) {
        assert.equal(lessonsView(t.home, [R], false, t.w.now)[0]?.proposed ?? false, false);
        await t.fault(i);
        assert.equal(await t.engine.answer("sensors", "put-back", true, HUMAN), "repaired");
      }
      assert.equal((await post({ ...lesson, op: "promote" })).status, 400, "not confirmed");
      assert.equal((await post({ ...lesson, op: "raise" })).status, 400);
      assert.equal((await post({ ...lesson, remedy: "other", op: "undo" })).status, 404);
      const up = await post({ ...lesson, op: "promote", confirm: true });
      assert.deepEqual([up.status, up.lesson], [200, { symptom, remedy: "put-back", cause: "entries-removed", level: 3, origin: "core", state: "promoted", proposed: false, tries: 5, successes: 5, successesInARow: 5, failuresInARow: 0, last: { at: at(4).toISOString(), ok: true } }]);
      await t.fault(5);
      assert.deepEqual([t.w.ran, t.engine.state()[0]!.state], [["sensors.restore"], "ok"], "alone now");
      assert.equal((await post({ ...lesson, op: "undo" })).lesson?.["state"], "none");
      assert.equal((await post({ ...lesson, op: "undo" })).status, 409);
      await t.fault(6);
      assert.deepEqual([t.w.ran, t.engine.state()[0]!.repair], [[], "waiting"], "it asks again");
    } finally {
      await s.close();
    }
  });
});
