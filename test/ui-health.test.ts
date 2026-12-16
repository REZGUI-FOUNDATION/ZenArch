// The Health page (P6-109): the object of the server is the one the page reads, every code of the core has plain words,
// and what the page says first. Pure, but for one server that answers with a real view.
import assert from "node:assert/strict";
import { test } from "node:test";
import { AREAS, SYMPTOMS } from "../src/core/repair/check.ts";
import { REMEDIES } from "../src/core/repair/remedies.ts";
import { STEPS } from "../src/core/repair/steps-table.ts";
import type { HealthView } from "../src/server/health-route.ts";
import { casesOf, inOrder, leadName, postHealth, readHealth, signOf, toHealth } from "../ui/src/lib/health.ts";
import type { Health, Incident, Lesson, Part } from "../ui/src/lib/health.ts";
import { askText, causeText, evidenceText, faultText, kindOfState, partName, resultOf, stepText, tipText, whyText, willText } from "../ui/src/lib/health-words.ts";
import { translate } from "../ui/src/lib/i18n.ts";
import type { T } from "../ui/src/lib/i18n.ts";

const en: T = (key, vars) => translate("en", key, vars);
const ar: T = (key, vars) => translate("ar", key, vars);
const at = "2026-12-16T10:00:00.000Z";
const part = (p: Partial<Part>): Part => ({ part: "index", state: "ok", evidence: {}, checkedAt: at, since: at, repair: "none", ...p });
const incident = (i: Partial<Incident>): Incident => ({ incident: "inc-00000001", try: 1, part: "index", state: "broken", symptom: "index-unreadable", evidence: {}, cause: "index-damaged", remedy: "index-remove", steps: [], level: 2, result: "repaired", allowed: "alone", rule: null, after: null, ms: 1, ts: at, interrupted: false, ...i });
const server: HealthView = { v: 1, state: "ok", parts: [], waiting: [], incidents: [], warnings: [], lessons: [], shared: { off: false, repairs: [], problems: [] }, unknown: { faults: [], leads: [], waits: "no-lead", asks: [], learned: [], damaged: false }, setting: { repairOutside: "ask", aloneNow: false } };
/** The page's type is the server's type: a changed shape stops the type check here. */
const health: Health = server;

test("the page takes the server's object and nothing with another outline", () => {
  assert.equal(toHealth(JSON.parse(JSON.stringify(server)))?.state, "ok");
  for (const bad of [null, [], {}, { ...server, v: 2 }, { ...server, parts: {} }, { ...server, shared: null }]) assert.equal(toHealth(bad), undefined);
});

test("every part, fault, cause, repair and step of the core has plain words in both languages", () => {
  for (const t of [en, ar]) {
    const said = (word: string, code: string) => assert.ok(word !== code && word.length > 0, `no word for ${code}`);
    for (const a of AREAS.filter((a) => a !== "plugin" && a !== "adapter")) said(partName(a, t), a);
    for (const s of SYMPTOMS) said(faultText(s, t), s);
    for (const r of REMEDIES) {
      said(causeText(r.cause, t), r.cause);
      if (r.steps.length > 0) assert.notEqual(willText(r.id, health, t), t("health.waits.unknown", { id: r.id }), r.id);
    }
    for (const s of Object.keys(STEPS)) said(stepText(s, t), s);
  }
  assert.equal(partName("control:budgets", en), "Settings file: budgets");
  assert.equal(partName("adapter:paperclip", en), "Connection to Paperclip");
  assert.equal(partName("new-area:x", en), "new-area:x", "an unknown code is shown as it is");
});

test("a repair from the community is told by its steps, and one that cannot be told names its id", () => {
  const shared = { id: "index-unreadable-c91132dd", part: "index", symptom: "index-unreadable", cause: "index-damaged", steps: ["index.remove", "audit.segment"], level: 2, title: "x", reason: "y", counts: { tries: 5, successes: 5, rollbacks: 0 }, on: true, link: "https://example.org" } as const;
  const h: Health = { ...health, shared: { off: false, repairs: [{ ...shared, steps: [...shared.steps] }], problems: [] } };
  assert.equal(willText(shared.id, h, en), "It will remove the damaged index, which is built again, then start a new part of the audit log.");
  assert.equal(willText("something-else", h, en), "It runs the repair something-else.");
});

test("the sign is quiet while all is well, and what waits comes before what is broken", () => {
  assert.equal(signOf(undefined), undefined);
  assert.equal(signOf(health), undefined);
  assert.equal(signOf({ ...health, state: "unknown" }), undefined, "the first check still runs");
  assert.equal(signOf({ ...health, state: "weak" }), "weak");
  const waiting = [{ part: "sensors", evidence: {}, since: at, remedy: "sensors-install", cause: "entries-changed", level: 3, origin: "core" }] as const;
  assert.equal(signOf({ ...health, state: "broken", waiting: [...waiting] }), "waiting");
  assert.deepEqual(inOrder([part({ part: "disk" }), part({ part: "audit", state: "weak" }), part({ part: "index", state: "broken" })]).map((p) => p.part), ["index", "audit", "disk"]);
  assert.equal(kindOfState(part({ state: "broken", repair: "waiting" })), "needs");
});

test("one entry per fault: the newest try says how it stands, the tries follow in their order", () => {
  const [second, first, other] = [incident({ try: 2, result: "repaired" }), incident({ try: 1, result: "rolled-back" }), incident({ incident: "inc-00000002", result: "told" })];
  const cases = casesOf([second, first, other]);
  assert.deepEqual(cases.map((c) => [c.newest.result, c.tries.map((i) => i.try)]), [["repaired", [1, 2]], ["told", [1]]]);
  assert.equal(resultOf(incident({ result: "started", interrupted: true }), en).word, "Cut short");
  assert.equal(whyText(incident({ result: "refused", rule: "halt" }), en), "Everything is stopped. It is tried again after you resume.");
  assert.equal(whyText(incident({ result: "refused", rule: "deny" }), en), "A rule says no: deny");
  assert.equal(whyText(incident({}), en), undefined);
});

test("the evidence is plain facts, and a part that cannot repair itself says what to do", () => {
  assert.deepEqual(evidenceText("control:budgets", { how: "not-json", copy: true, copyHours: 0 }, en), ["The text is cut or damaged", "Last good copy: under an hour old"]);
  assert.deepEqual(evidenceText("sensors", { entries: "none", accepted: "unknown", missing: 17, expected: 17, lastEventMinutes: -1 }, en), ["Not installed. That is your choice."]);
  assert.deepEqual(evidenceText("sensors", { entries: "partial", accepted: "yes", missing: 2, expected: 17, lastEventMinutes: 4 }, en), ["Missing entries: 2 of 17", "Last event: 4 min ago"]);
  assert.match(tipText(part({ part: "adapter:openclaw", state: "broken", symptom: "adapter-silent" }), en)!, /^Start the tool/);
  assert.equal(tipText(part({ state: "broken", symptom: "disk-full", repair: "waiting" }), en), undefined);
});

test("it never says that a repair runs alone when the core always asks", () => {
  const lesson = (remedy: string, level: Lesson["level"]): Lesson => ({ symptom: "x", remedy, cause: "y", level, origin: "core", state: "none", proposed: false, tries: 1, successes: 1, successesInARow: 1, failuresInARow: 0, last: { at, ok: true } });
  for (const r of REMEDIES.filter((r) => r.steps.length > 0)) {
    const asks = r.steps.some((s) => STEPS[s]!.asks === true);
    const level = Math.max(...r.steps.map((s) => STEPS[s]!.level)) as Lesson["level"];
    assert.equal(askText(lesson(r.id, level), true, en) === "Asks you first", asks, r.id);
  }
  assert.equal(askText(lesson("sensors-put-back", 3), false, en), "Asks you first");
  assert.equal(askText({ ...lesson("plugin-x", 1), origin: "community" }, true, en), "Asks you first");
});

test("a repair a lead proposed is told by its steps, and two leads of one folder can be told apart (P6-101)", () => {
  const learned = { id: "plugin-stopped-0a1b2c3d", symptom: "plugin-stopped", cause: "crashed-too-often", steps: ["plugin.start", "plugin.start"], level: 1 as const, kept: false, at };
  const h: Health = { ...health, unknown: { ...server.unknown!, learned: [learned] } };
  for (const t of [en, ar]) {
    assert.notEqual(willText(learned.id, h, t), t("health.waits.unknown", { id: learned.id }));
    assert.equal(willText("gone-0a1b2c3d", h, t), t("health.waits.unknown", { id: "gone-0a1b2c3d" }), "a forgotten one is named, never guessed");
  }
  const one = { id: "session:aaaa-11111111", project: "shop", canReport: true };
  const two = { id: "session:bbbb-22222222", project: "shop", canReport: false };
  assert.deepEqual(leadName(one, [one]), { project: "shop" });
  assert.deepEqual([leadName(one, [one, two]), leadName(two, [one, two])], [{ id: "shop 11111111" }, { id: "shop 22222222" }]);
  assert.deepEqual(leadName({ ...one, project: "" }, [one]), { id: "11111111" });
});

test("an answer gives the new health or the server's reason, and never throws", async () => {
  const reply = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
  const ok = await postHealth("/x", {}, reply(200, { ok: true, result: "repaired", health: server }));
  assert.deepEqual([ok.ok, ok.ok && ok.result, ok.health?.state], [true, "repaired", "ok"]);
  assert.equal((await readHealth(reply(200, server)))?.state, "ok");
  assert.deepEqual([await readHealth(reply(500, { error: "no" })), await readHealth((async () => { throw new Error("off"); }) as unknown as typeof fetch)], [undefined, undefined]);
  const faults = { ...server.unknown!, waits: "busy" };
  assert.deepEqual(await postHealth("/x", {}, reply(409, { error: "Nothing was done: the text changed.", unknown: faults })), { ok: false, why: "Nothing was done: the text changed.", unknown: faults });
  assert.deepEqual(await postHealth("/x", {}, reply(409, { error: "Nothing was done." })), { ok: false, why: "Nothing was done." });
  assert.deepEqual(await postHealth("/x", {}, (async () => { throw new Error("off"); }) as unknown as typeof fetch), { ok: false, why: "" });
});
