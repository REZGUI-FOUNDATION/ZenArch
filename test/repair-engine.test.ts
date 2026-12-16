// Task P6-096: the engine. The parts here are fakes with a switch, so each test sees exactly one rule: verify with
// the check and not with the step, roll back, one remedy at a time, three tries, the human, and the record.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { halt, resume } from "../src/core/halt.ts";
import { Journal } from "../src/core/journal.ts";
import { Health } from "../src/core/repair/check.ts";
import type { Check, Finding } from "../src/core/repair/check.ts";
import { checkContext } from "../src/core/repair/checks.ts";
import { RepairEngine } from "../src/core/repair/engine.ts";
import { foldIncidents, INCIDENT } from "../src/core/repair/incident.ts";
import type { Incident } from "../src/core/repair/incident.ts";
import { levelOf, STEPS } from "../src/core/repair/levels.ts";
import { diagnose, REMEDIES } from "../src/core/repair/remedies.ts";
import type { Remedy } from "../src/core/repair/remedies.ts";
import type { Step } from "../src/core/repair/steps.ts";

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const HUMAN = { kind: "human" } as const;
const remedy = (id: string, steps: string[]): Remedy => ({ id, symptom: "index-unreadable", cause: "test", steps });

/** One fake part: `index` is broken while `world.broken` is true. Steps are real names with fake functions. */
function setup(remedies: Remedy[], steps: Record<string, Step>, areaCheck?: Check) {
  const home = mkdtempSync(path.join(tmpdir(), "zenarch-engine-"));
  dirs.push(home);
  const world = { broken: true, now: new Date("2026-12-16T10:00:00Z"), log: [] as string[], free: 1e12 };
  const ctx = checkContext(home, { settingsFile: path.join(home, "none.json"), now: () => world.now, freeBytes: async () => world.free });
  const ok = (part: string): Finding[] => [{ part, state: "ok", evidence: {} }];
  const index: Check = areaCheck ?? (() => (world.broken ? [{ part: "index", state: "broken", symptom: "index-unreadable", evidence: { n: 1 } }] : ok("index")));
  const health = new Health(ctx, { disk: () => (world.free < 1 ? [{ part: "disk", state: "broken", symptom: "disk-full", evidence: {} }] : ok("disk")), audit: () => ok("audit"), control: () => ok("control"), sensors: () => ok("sensors"), plugin: () => [], adapter: () => [], index });
  const engine = new RepairEngine(ctx, health, { remedies: [...remedies, ...REMEDIES.filter((r) => r.symptom.startsWith("disk-"))], steps, confirmMs: 0 });
  const records = () => new Journal(home).readAll().records.filter((r) => r.type === INCIDENT);
  return { home, world, engine, health, records, results: () => foldIncidents(records()).map((i) => `${i.try} ${i.remedy} ${i.result}`) };
}
const part = (e: RepairEngine) => e.state().find((p) => p.part === "index")!;

describe("the repair engine (P6-096)", () => {
  it("repairs, and the record says what happened", async () => {
    const t = setup([remedy("rebuild", ["index.remove"])], { "index.remove": () => ((t.world.broken = false), () => undefined) });
    await t.engine.round();
    assert.deepEqual([part(t.engine).state, part(t.engine).repair], ["ok", "none"]);
    const all = t.records();
    assert.deepEqual(all.map((r) => (r.data as Incident).result), ["started", "repaired"]);
    const { incident, ms, steps, ...rest } = all[1]!.data as Incident;
    assert.match(incident, /^inc-[0-9a-f]{8}$/);
    assert.equal(typeof ms, "number");
    assert.deepEqual(steps.map((s) => [s.step, s.ok]), [["index.remove", true]]);
    assert.deepEqual(rest, { v: 1, try: 1, part: "index", state: "broken", symptom: "index-unreadable", evidence: { n: 1 }, cause: "test", remedy: "rebuild", level: 2, result: "repaired", allowed: "alone", rule: "repair-level", after: { state: "ok", symptom: null } });
    assert.equal(foldIncidents(all).length, 1);
    assert.ok(new AuditLog(t.home).verify().ok);
    await t.engine.round();
    assert.equal(t.records().length, 2, "a sound part writes nothing");
  });

  it("a remedy that lies is caught by the check, rolled back in reverse order, and the next one follows", async () => {
    const t = setup([remedy("liar", ["plugin.start", "index.remove"]), remedy("honest", ["document.own"])], {
      "plugin.start": () => (t.world.log.push("a"), () => void t.world.log.push("undo a")),
      "index.remove": () => (t.world.log.push("b"), () => void t.world.log.push("undo b")),
      "document.own": () => ((t.world.broken = false), () => undefined),
    });
    await t.engine.round();
    assert.deepEqual(t.world.log, ["a", "b", "undo b", "undo a"]);
    assert.deepEqual(t.results(), ["1 liar rolled-back", "2 honest repaired"]);
  });

  it("a step that fails puts back the earlier steps; a rollback that fails says so; no error text is kept", async () => {
    const t = setup([remedy("half", ["plugin.start", "index.remove"]), remedy("stuck", ["plugin.start"])], {
      "plugin.start": () => (t.world.log.push("a"), () => {
        t.world.log.push("undo a");
        if (t.world.log.length > 2) throw new Error("no");
      }),
      "index.remove": () => {
        throw new Error(`cannot open ${t.home}`);
      },
    });
    await t.engine.round();
    assert.deepEqual(t.results(), ["1 half rolled-back", "2 stuck rollback-failed", "2 null set-aside"]);
    assert.ok(!JSON.stringify(t.records()).includes(path.basename(t.home)));
  });

  it("a check that breaks during the repair is never taken for good news", async () => {
    let blind = false;
    const control: Check = () => {
      if (blind) throw new Error("x");
      return [{ part: "control:limits", state: "broken", symptom: "document-damaged", evidence: {} }];
    };
    const t = setup([], {});
    const ctx = checkContext(t.home, { now: () => t.world.now, freeBytes: async () => 1e12 });
    const none: Check = () => [];
    const health = new Health(ctx, { disk: none, audit: none, control, index: none, sensors: none, plugin: none, adapter: none });
    const engine = new RepairEngine(ctx, health, { confirmMs: 0, remedies: [{ id: "x", symptom: "document-damaged", cause: "c", steps: ["index.remove"] }], steps: { "index.remove": () => ((blind = true), () => void t.world.log.push("undo")) } });
    await engine.round(["control"]);
    assert.deepEqual(t.results(), ["1 x rolled-back"]);
    assert.deepEqual(t.world.log, ["undo"]);
  });

  it("a fault that passes by itself is left alone", async () => {
    let looks = 0;
    const t = setup([remedy("rebuild", ["index.remove"])], { "index.remove": () => assert.fail("must not act") }, () => (++looks === 1 ? [{ part: "index", state: "broken", symptom: "index-unreadable", evidence: {} }] : [{ part: "index", state: "ok", evidence: {} }]));
    await t.engine.round();
    assert.deepEqual(t.results(), []);
  });

  it("a loop of faults ends set aside after three tries in ten minutes, also when each try works; the human brings it back", async () => {
    const t = setup([remedy("rebuild", ["index.remove"])], { "index.remove": () => ((t.world.broken = false), () => undefined) });
    for (let i = 0; i < 6; i++) {
      t.world.broken = true;
      t.world.now = new Date(t.world.now.getTime() + 60_000);
      await t.engine.round();
    }
    const done = foldIncidents(t.records());
    assert.equal(done.filter((i) => i.result === "repaired").length, 3);
    assert.deepEqual(done.filter((i) => i.result === "set-aside").map((i) => i.rule), ["tries"]);
    assert.equal(part(t.engine).repair, "set-aside");
    t.world.now = new Date(t.world.now.getTime() + 60 * 60_000);
    await t.engine.round();
    assert.equal(part(t.engine).state, "broken", "time alone does not bring it back");
    assert.throws(() => t.engine.retry("index", { kind: "agent", id: "a" }), /only the human/);
    await t.engine.retry("index", HUMAN);
    assert.equal(part(t.engine).state, "ok");
  });

  it("level 3 waits for the human; only the human answers, only the remedy that waits", async () => {
    const t = setup([remedy("outside", ["sensors.restore"])], { "sensors.restore": () => ((t.world.broken = false), () => undefined) });
    await t.engine.round();
    await t.engine.round();
    assert.deepEqual(t.results(), ["0 outside asked"], "asked once, not every round");
    assert.deepEqual(part(t.engine).waits, { remedy: "outside", cause: "test", level: 3, origin: "core" });
    assert.throws(() => t.engine.answer("index", "outside", true, { kind: "automation", id: "repair" }), /only the human/);
    assert.equal(await t.engine.answer("index", "other", true, HUMAN), false);
    assert.equal(t.world.broken, true);
    assert.equal(await t.engine.answer("index", "outside", true, HUMAN), "repaired");
    assert.equal(part(t.engine).state, "ok");
    const last = foldIncidents(t.records()).at(-1)!;
    assert.deepEqual([last.result, last.allowed], ["repaired", "human"]);
  });

  it("a no is kept: ZenArch does not ask again for the same fault", async () => {
    const t = setup([remedy("outside", ["sensors.restore"])], { "sensors.restore": () => assert.fail("must not act") });
    await t.engine.round();
    await t.engine.answer("index", "outside", false, HUMAN);
    await t.engine.round();
    assert.deepEqual(t.results(), ["0 outside declined"]);
    assert.equal(part(t.engine).repair, "set-aside");
  });

  it("the emergency stop holds levels 1 to 3 and lets level 0 look; after a resume the repair goes on", async () => {
    const t = setup([remedy("look", ["adapter.retry"]), remedy("rebuild", ["index.remove"])], { "adapter.retry": () => (t.world.log.push("look"), () => undefined), "index.remove": () => ((t.world.broken = false), () => undefined) });
    halt(t.home, HUMAN, t.world.now);
    await t.engine.round();
    await t.engine.round();
    assert.deepEqual(t.world.log, ["look"]);
    assert.deepEqual(t.results(), ["1 look rolled-back", "1 rebuild refused"]);
    assert.equal(t.world.broken, true);
    resume(t.home, HUMAN, t.world.now);
    await t.engine.round();
    assert.equal(t.world.broken, false);
  });

  it("with a full disk nothing that writes is tried, and the human is told once", async () => {
    const t = setup([remedy("rebuild", ["index.remove"])], { "index.remove": () => assert.fail("must not act") });
    t.world.free = 0;
    await t.engine.round();
    await t.engine.round();
    assert.deepEqual(t.results(), ["0 disk-tell told", "0 rebuild refused"]);
  });

  it("with a damaged audit log nothing above level 0 runs", async () => {
    const t = setup([remedy("rebuild", ["index.remove"])], { "index.remove": () => assert.fail("must not act") });
    mkdirSync(path.join(t.home, "audit"));
    writeFileSync(path.join(t.home, "audit", "2026-12-16.jsonl"), '{"v":1,');
    await t.engine.round();
    assert.deepEqual(foldIncidents(t.records()).map((i) => [i.result, i.rule]), [["refused", "audit"]]);
    assert.equal(readFileSync(path.join(t.home, "audit", readdirSync(path.join(t.home, "audit"))[0]!), "utf8"), '{"v":1,');
  });

  it("remedies are plain data: they survive a JSON file, every step has a level, none is level 4", () => {
    assert.deepEqual(JSON.parse(JSON.stringify(REMEDIES)), REMEDIES);
    for (const r of REMEDIES) {
      assert.ok(r.steps.every((s) => Object.hasOwn(STEPS, s)), r.id);
      if (r.steps.length > 0) assert.ok(levelOf(r.steps) < 4, r.id);
    }
    const p = { part: "index", state: "broken" as const, symptom: "index-unreadable" as const, evidence: { how: "a" }, checkedAt: "", since: "" };
    const list: Remedy[] = [{ ...remedy("1", []), part: "other" }, { ...remedy("2", []), when: { how: "b" } }, { ...remedy("3", []), when: { how: "a" }, part: "index" }];
    assert.deepEqual(diagnose(p, list).map((r) => r.id), ["3"]);
  });

  it("a signal starts one round soon, and nothing after stop", async () => {
    const t = setup([], {});
    let runs = 0;
    const round = t.engine.round.bind(t.engine);
    t.engine.round = (a) => (runs++, round(a));
    t.engine.signal("index");
    await t.engine.start(3600_000);
    t.engine.signal("index");
    t.engine.signal("index");
    await new Promise((r) => setTimeout(r, 1200));
    assert.equal(runs, 2);
    t.engine.signal("index");
    t.engine.stop();
    await new Promise((r) => setTimeout(r, 1200));
    assert.equal(runs, 2);
  });
});
