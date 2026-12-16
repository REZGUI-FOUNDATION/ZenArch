// Task P6-102: the shared repair file. What may be in it, what can never get in, and that it starts as "asks".
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { checkEnvelope } from "../src/core/actions.ts";
import { halt } from "../src/core/halt.ts";
import { Health } from "../src/core/repair/check.ts";
import type { Check } from "../src/core/repair/check.ts";
import { checkContext } from "../src/core/repair/checks.ts";
import { RepairEngine } from "../src/core/repair/engine.ts";
import { IncidentHistory } from "../src/core/repair/history.ts";
import { inOrder } from "../src/core/repair/learning.ts";
import type { Lesson } from "../src/core/repair/learning.ts";
import { answerLesson, lessonsView, recordOutcome, scoreOf } from "../src/core/repair/lessons.ts";
import { decideRepair, REPAIR_SOURCE } from "../src/core/repair/levels.ts";
import type { Remedy } from "../src/core/repair/remedies.ts";
import { loadShared, SHARED_DIR, SHARED_DOC, SharedRepairs } from "../src/core/repair/shared-load.ts";
import { checkShared, fileText, lineProblem, makeShared, remedyOf, sharedId } from "../src/core/repair/shared.ts";
import type { SharedRepair } from "../src/core/repair/shared.ts";
import { WRITE_PATHS } from "../src/server/guard.ts";
import { healthRoute, REPAIR_SHARED_PATH } from "../src/server/health-route.ts";
import { startServer } from "../src/server/http.ts";

const FIXTURES = path.join(import.meta.dirname, "fixtures", "repairs");
const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const fresh = () => {
  const dir = mkdtempSync(path.join(tmpdir(), "zenarch-shared-"));
  dirs.push(dir);
  return dir;
};
const HUMAN = { kind: "human" } as const;
const good = loadShared(FIXTURES, new Set()).repairs.find((r) => r.part === "index")!;
/** The file with one change, and the id made right again so that only the change is judged. */
const changed = (over: object) => {
  const r = { ...good, ...over } as SharedRepair;
  return fileText({ ...r, id: sharedId(r) });
};

describe("the checker (P6-102)", () => {
  it("accepts the fixtures, also with Windows line ends, and gives the remedy with its mark", () => {
    const { repairs, problems } = loadShared(FIXTURES, new Set());
    assert.deepEqual([repairs.map((r) => r.part), problems], [["audit", "control", "index", "plugin", "adapter"], []]);
    assert.ok(checkShared(fileText(good).replace(/\n/g, "\r\n"), `index/${good.id}.json`).repair);
    assert.deepEqual(remedyOf(good), { id: good.id, symptom: "index-unreadable", cause: "index-damaged", steps: ["index.remove"], origin: "community", record: { tries: 5, successes: 5 } });
  });

  it("refuses a level above 2, a step that always asks, an unknown step, and a step of another part", () => {
    for (const steps of [["sensors.restore"], ["sensors.install"], ["document.restore"], ["log.delete"], ["rm -rf /"], ["index.remove", "sensors.restore"], ["plugin.start"], [], Array(6).fill("index.remove")]) assert.ok(checkShared(changed({ steps })).problems, steps.join());
    assert.match(checkShared(changed({ part: "control", check: "control", symptom: "document-damaged", cause: "document-damaged", steps: ["document.safe"] })).problems!.join(), /by the core only/);
  });

  it("refuses a command, an address, a path, a digit, a secret or a hidden text in every field", () => {
    for (const title of ["see https://x.y", "look at C:/Users/me", "run rm -rf", "mail me@x.y", "call 0555123456", "example.com has it", "a\nb", "Réparation", "a".repeat(40), " leading", "x".repeat(201), "tick `this`", "<b>"]) assert.ok(title === "run rm -rf" || checkShared(changed({ title })).problems, title);
    for (const over of [{ cause: "my-laptop" }, { os: "windows 11 pro" }, { node: 24.1 }, { version: "0.1.0-karim" }, { when: { path: true } }, { when: { cut: "yes" } }, { rollback: "none" }, { extra: 1 }, { v: 2 }]) {
      const text = `${JSON.stringify({ ...good, ...over }, null, 2)}\n`;
      assert.ok(checkShared(text).problems, JSON.stringify(over));
    }
    const text = fileText(good);
    for (const hidden of [text.replace("{", "{ "), `${text} `, text.replace('"v": 1,', '"v": 1,\n  "v": 1,'), text.replace("index-damaged", "index\\u002ddamaged"), "{", "[]", "null", "x".repeat(5000)]) assert.ok(checkShared(hidden).problems);
    for (const p of checkShared(changed({ title: "see https://secret.example" })).problems!) assert.ok(!p.includes("secret.example"), "a problem never quotes the file");
  });

  it("refuses counts that do not add up, too few successes, a wrong id and a wrong place", () => {
    for (const counts of [{ tries: 4, successes: 4, rollbacks: 0 }, { tries: 9, successes: 5, rollbacks: 0 }, { tries: 900, successes: 900, rollbacks: 0 }]) assert.ok(checkShared(changed({ counts })).problems);
    assert.match(checkShared(fileText({ ...good, id: "index-unreadable-karim123" })).problems!.join(), /id does not match/);
    assert.match(checkShared(fileText(good), `audit/${good.id}.json`).problems!.join(), /own place/);
  });

  it("a plain sentence is fine", () => assert.equal(lineProblem("The index was damaged, so it is removed (and built again)."), undefined));
});

describe("the maker (P6-102)", () => {
  const remedy: Remedy = { id: "local-one", symptom: "index-unreadable", cause: "index-damaged", steps: ["index.remove"], origin: "local" };
  const now = { at: new Date("2026-12-10T10:00:00Z"), version: "0.1" };
  const on = { os: "linux", node: 24 } as const;
  const lesson = (results: string, over: Partial<Lesson> = {}): Lesson => ({ steps: ["index.remove"], outcomes: [...results].map((r, i) => ({ at: `2026-12-0${1 + (i % 9)}T10:00:00.000Z`, ok: r === "+", version: "0.1" })), state: "none", ...over });

  it("makes the exact file from five checked successes, the same on every PC; fewer, a last failure or a demotion make none", () => {
    const made = makeShared(remedy, lesson("+++++"), now, on);
    assert.ok("text" in made);
    assert.equal(made.text, readFileSync(path.join(FIXTURES, "index", `${good.id}.json`), "utf8").replace(/\r\n/g, "\n"));
    assert.deepEqual([made.path, made.edited], [`repairs/index/${good.id}.json`, false]);
    assert.ok("problems" in makeShared(remedy, lesson("++++"), now, on));
    assert.ok("problems" in makeShared(remedy, lesson("+++++-"), now, on));
    assert.ok("problems" in makeShared(remedy, lesson("+++++", { state: "demoted" }), now, on));
    assert.ok("problems" in makeShared({ ...remedy, steps: ["sensors.restore"] }, lesson("+++++", { steps: ["sensors.restore"] }), now, on), "never level 3");
    const edited = makeShared(remedy, lesson("+++++"), now, on, { title: "A better title" });
    assert.ok("text" in edited && edited.edited);
    assert.ok("problems" in makeShared(remedy, lesson("+++++"), now, on, { title: "see http://x.y" }));
  });

  it("no path, name, time, id or address gets in, whatever the lesson and the remedy hold (800 hostile cases)", () => {
    const hostile = ["karim-laptop", "C:\\Users\\karim\\secret", "/home/karim/x", "https://evil.example/x", "10.0.0.7", "me@mail.example", "2026-12-04T10:00:00.000Z", "inc-0a1b2c3d", "sess-99f", "sk-ant-" + "a1B2".repeat(8), "a\u202eb", "x\u0000y", "__proto__", "repair of project-zeus"];
    let seed = 7;
    const rnd = (n: number): number => (seed = (seed * 1103515245 + 12345) % 2 ** 31) % n;
    const bad = (): string => hostile[rnd(hostile.length)]!;
    let files = 0;
    for (let i = 0; i < 800; i++) {
      const r = { ...remedy, id: bad(), part: `control:${bad()}`, record: { tries: 99, note: bad() }, note: bad() } as unknown as Record<string, unknown>;
      const l = { ...lesson("+".repeat(5 + rnd(5))), from: bad(), since: bad(), who: bad() } as unknown as Record<string, unknown>;
      l["outcomes"] = (l["outcomes"] as object[]).map((o) => ({ ...o, by: bad(), path: bad() }));
      const where = { ...on } as Record<string, unknown>;
      // Most cases are hostile only beside the fields that are read; the others also in one that is read.
      const hit = rnd(12);
      if (hit === 0) r["cause"] = bad();
      if (hit === 1) r["symptom"] = bad();
      if (hit === 2) r["when"] = { [bad()]: true };
      if (hit === 3) r["when"] = { cut: bad() };
      if (hit === 4) r["steps"] = l["steps"] = ["index.remove", bad()];
      if (hit === 5) where["os"] = bad();
      const made = makeShared(r as unknown as Remedy, l as unknown as Lesson, hit === 6 ? { ...now, version: bad() } : now, where as never);
      if (!("text" in made)) continue;
      files++;
      for (const h of hostile) assert.ok(!made.text.includes(h) && !made.path.includes(h), h);
      assert.ok(!/[\\/@]|\d{4}-\d\d|\d+\.\d+\.\d+|:\/\//.test(made.text), made.text);
      assert.ok(checkShared(made.text, made.path.slice("repairs/".length)).repair);
    }
    assert.ok(files > 200, `${files} files were made`);
  });
});

describe("loading (P6-102)", () => {
  it("nothing real is shipped yet, and the folder goes with the package", () => {
    assert.deepEqual(loadShared(SHARED_DIR), { repairs: [], problems: [] });
    assert.ok((JSON.parse(readFileSync("package.json", "utf8")) as { files: string[] }).files.includes("repairs/"));
    assert.deepEqual(loadShared(path.join(fresh(), "none")), { repairs: [], problems: [] });
  });

  it("a bad file is left out and reported, the others load; an id ZenArch has keeps its own", () => {
    const dir = fresh();
    cpSync(FIXTURES, dir, { recursive: true });
    writeFileSync(path.join(dir, "index", "broken.json"), "{");
    writeFileSync(path.join(dir, "index", "A Name.json"), "{}");
    mkdirSync(path.join(dir, "index", "folder.json"));
    const got = loadShared(dir, new Set([good.id]));
    assert.equal(got.repairs.length, 4);
    assert.deepEqual(got.problems.map((p) => p.file), ["index/(a file with another kind of name)", "index/broken.json", "index/folder.json", `index/${good.id}.json`]);
    assert.match(got.problems[3]!.why, /that one wins/);
  });
});

const decide = (home: string, r: Remedy, source: object = REPAIR_SOURCE) => {
  const e = checkEnvelope({ kind: "repair.run", target: "index", params: { remedy: r.id, steps: r.steps, symptom: r.symptom, origin: r.origin }, source });
  assert.ok(!("error" in e), JSON.stringify(e));
  return decideRepair(home, e);
};

describe("what a shared repair may do (P6-102)", () => {
  const R = remedyOf(good);

  it("it asks at every level, whatever its record says, until five successes here and the human's yes", () => {
    const home = fresh();
    const boast: Remedy = { ...R, record: { tries: 20, successes: 20 } };
    assert.deepEqual([decide(home, boast).decision, decide(home, boast).rule], ["ask", "repair-shared"]);
    assert.equal(decide(home, { ...boast, steps: ["adapter.retry"] }).decision, "ask", "level 0 too");
    assert.equal(decide(home, boast, HUMAN).decision, "allow");
    const day = (n: number) => new Date(Date.now() - (10 - n) * 86_400_000);
    for (let i = 0; i < 5; i++) {
      assert.equal(lessonsView(home, [boast], false, day(i))[0]?.proposed ?? false, false);
      recordOutcome(home, R.symptom, boast, true, day(i));
    }
    assert.deepEqual(lessonsView(home, [boast], false, day(5)).map((l) => [l.origin, l.proposed]), [["community", true]]);
    assert.equal(decide(home, boast).decision, "ask", "a proposal is not a yes");
    answerLesson(home, HUMAN, boast, "promote", false);
    assert.equal(decide(home, boast).decision, "allow");
    answerLesson(home, HUMAN, boast, "undo", false);
    assert.equal(decide(home, boast).decision, "ask");
  });

  it("its record orders only repairs that ask: never before one that runs alone, and local results come first", () => {
    const home = fresh();
    const own: Remedy = { id: "own", symptom: R.symptom, cause: "c", steps: ["index.remove"] };
    const weak: Remedy = { ...R, id: "weak", record: { tries: 10, successes: 5 } };
    const strong: Remedy = { ...R, id: "strong", record: { tries: 20, successes: 20 } };
    const ids = () => inOrder([weak, strong, own], scoreOf(home, new Date())).map((r) => r.id);
    assert.deepEqual(ids(), ["own", "strong", "weak"]);
    recordOutcome(home, R.symptom, weak, true, new Date());
    assert.deepEqual(ids(), ["weak", "own", "strong"]);
  });

  function world(shared: SharedRepairs, own: Remedy[], home: string) {
    const w = { broken: true, ran: 0 };
    const ctx = checkContext(home, { settingsFile: path.join(home, "none.json"), freeBytes: async () => 1e12 });
    const none: Check = () => [];
    const index: Check = () => [w.broken ? { part: "index", state: "broken", symptom: "index-unreadable", evidence: {} } : { part: "index", state: "ok", evidence: {} }];
    const health = new Health(ctx, { disk: none, audit: none, control: none, sensors: none, plugin: none, adapter: none, index });
    const engine = new RepairEngine(ctx, health, { confirmMs: 0, remedies: own, shared: () => shared.remedies(), steps: { "index.remove": () => (w.ran++, (w.broken = false), () => undefined) } });
    return { w, engine };
  }

  it("in the engine: it waits for a yes, our own repair with the same id wins, and turning it off ends the question", async () => {
    const home = fresh();
    const shared = new SharedRepairs(home, { repairs: [good], problems: [] });
    const t = world(shared, [], home);
    await t.engine.round();
    assert.deepEqual([t.w.ran, t.engine.state()[0]!.waits?.origin], [0, "community"]);
    shared.turn(false, good.id, HUMAN);
    assert.equal(t.engine.state()[0]!.repair, "none");
    assert.equal(await t.engine.answer("index", good.id, true, HUMAN), false);
    shared.turn(true, good.id, HUMAN);
    await t.engine.round();
    assert.equal(await t.engine.answer("index", good.id, true, HUMAN), "repaired");
    const mine: Remedy = { id: good.id, symptom: "index-unreadable", cause: "mine", steps: ["index.remove"], origin: "local" };
    assert.deepEqual(world(shared, [mine], home).engine.remedies, [mine]);
  });

  it("the switch: human only, audited, one or all, on waits while stopped, a damaged one means off", async () => {
    const home = fresh();
    const shared = new SharedRepairs(home, { repairs: [good], problems: [{ file: "index/x.json", why: "the file is not JSON" }] });
    const t = world(shared, [], home);
    const s = await startServer({ home, port: 0, token: "tok", routes: [healthRoute(home, t.engine, new IncidentHistory(home), shared)] });
    const origin = `http://127.0.0.1:${s.port}`;
    const post = async (body: object) => {
      const res = await fetch(origin + REPAIR_SHARED_PATH, { method: "POST", headers: { "x-zenarch-token": "tok", origin, "sec-fetch-site": "same-origin", "content-type": "application/json" }, body: JSON.stringify(body) });
      const b = (await res.json()) as { health?: { shared: { off: boolean; repairs: { on: boolean }[] } } };
      return [res.status, b.health?.shared.off, b.health?.shared.repairs[0]?.on];
    };
    try {
      assert.ok(WRITE_PATHS.includes(REPAIR_SHARED_PATH));
      assert.deepEqual(await post({ on: false }), [200, true, false]);
      assert.deepEqual(shared.remedies(), []);
      assert.deepEqual(await post({ on: true }), [400, undefined, undefined], "not confirmed");
      assert.deepEqual(await post({ on: true, confirm: true }), [200, false, true]);
      assert.deepEqual(await post({ on: false, id: "nothing" }), [409, false, true]);
      for (const source of [{ kind: "agent", id: "a" }, REPAIR_SOURCE] as const) assert.throws(() => shared.turn(true, undefined, source), /only the human/);
      halt(home, HUMAN);
      assert.deepEqual(await post({ on: true, confirm: true }), [409, false, true]);
      assert.deepEqual(await post({ on: false }), [200, true, false], "off always works");
      writeFileSync(path.join(home, "control", `${SHARED_DOC}.json`), "{");
      assert.deepEqual([shared.remedies(), shared.view().off], [[], true]);
      assert.match(readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join(""), /"repair\.shared"/);
      assert.ok(existsSync(path.join(home, "control", `${SHARED_DOC}.json`)));
      assert.equal(shared.view().problems.length, 1);
    } finally {
      await s.close();
    }
  });
});
