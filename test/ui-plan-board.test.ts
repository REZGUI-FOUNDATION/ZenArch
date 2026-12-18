import assert from "node:assert/strict";
import { test } from "node:test";
import { planAr, planEn } from "../ui/src/lib/i18n-plan.ts";
import { addStep, arrowPath, arrows, askPlan, editable, KNOWN_CODES, lines, moveToStage, parseLine, parsePlans, parsePlansText, stagesOf, statusOf, toDoc, writePlan } from "../ui/src/lib/plan-board.ts";
import type { PlanStep, PlanView, StepView } from "../ui/src/lib/plan-board.ts";

const step = (id: string, after: string[] = [], extra: Record<string, unknown> = {}) => ({ id, title: `Step ${id}`, role: "build", who: { kind: "any" }, after, check: { kind: "tests", detail: "" }, limits: { minutes: 60, attempts: 2 }, ...extra });
const steps = [step("a"), step("b", ["a"]), step("c", ["a"]), step("d", ["b", "c"])] as PlanStep[];

test("stages: a step sits one column right of the last step it needs", () => {
  assert.deepEqual(stagesOf(steps), [["a"], ["b", "c"], ["d"]]);
  assert.deepEqual(stagesOf([{ id: "x", after: ["nope"] }]), [["x"]], "an unknown after is ignored");
  assert.deepEqual(stagesOf([{ id: "x", after: ["y"] }, { id: "y", after: ["x"] }]).flat().sort(), ["x", "y"], "a loop does not hang");
});

test("moving a card changes only after and keeps the order the server needs", () => {
  const out = moveToStage(steps, "c", 2);
  assert.ok(out);
  assert.deepEqual(out.find((s) => s.id === "c")?.after, ["b"], "c waits for the column before it, minus the steps that wait for c");
  assert.deepEqual(out.map((s) => s.title).sort(), steps.map((s) => s.title).sort(), "no title changes");
  assert.ok(out.findIndex((s) => s.id === "b") < out.findIndex((s) => s.id === "c"), "dependencies stay first");
  assert.equal(moveToStage(steps, "a", 0), undefined, "no change is no write");
  assert.deepEqual(moveToStage(steps, "d", 0)?.find((s) => s.id === "d")?.after, []);
  assert.equal(moveToStage(steps, "zzz", 1), undefined);
});

test("a card is never moved behind a step that waits for it (no loop)", () => {
  assert.equal(moveToStage(steps, "a", 2), undefined);
  assert.equal(moveToStage(steps, "b", 99), undefined, "the only step before it waits for it");
});

test("a stage past the last one starts a new column", () => {
  const out = moveToStage([step("a"), step("b", ["a"]), step("c", ["a"])] as PlanStep[], "c", 99);
  assert.ok(out);
  assert.deepEqual(stagesOf(out), [["a"], ["b"], ["c"]]);
});

test("add a step: it waits for the last column; full plans and empty titles add nothing", () => {
  const out = addStep(steps, { title: "  Ship it ", role: "write", check: "file" });
  assert.ok(out);
  const added = out.at(-1);
  assert.equal(added?.title, "Ship it");
  assert.deepEqual(added?.after, ["d"]);
  assert.match(added?.id ?? "", /^[a-z][a-z0-9-]{0,19}$/);
  assert.equal(addStep(steps, { title: "  ", role: "other", check: "human" }), undefined);
  const full = Array.from({ length: 20 }, (_, i) => step(`s${i + 1}`)) as PlanStep[];
  assert.equal(addStep(full, { title: "x", role: "other", check: "human" }), undefined);
});

test("toDoc drops what is only runtime", () => {
  const doc = toDoc({ goal: "g", steps: [{ ...steps[0]!, state: "done", attempt: 2, agent: "x" } as unknown as PlanStep] });
  assert.deepEqual(Object.keys(doc.steps[0]!).sort(), ["after", "check", "id", "limits", "role", "title", "who"]);
});

test("plans parse: broken plans and steps are dropped, defaults fill the rest", () => {
  const view = (extra: Record<string, unknown> = {}) => ({ id: "op-0123abcd", state: "running", goal: "g", title: "", steps: [step("a", [], { state: "done" }), { id: 1 }], ...extra });
  const list = parsePlans({ plans: [view(), { id: "x" }, view({ state: "nope" })] });
  assert.equal(list.length, 1);
  assert.deepEqual(list[0]!.steps.map((s) => s.id), ["a"]);
  assert.equal(parsePlansText("{not json"), undefined);
  assert.equal(parsePlansText(JSON.stringify({ plans: [view()] }))?.length, 1);
  assert.deepEqual(parsePlans({ plans: [view({ pause: { code: "ZEN-PLAN-02", step: "a", reason: "bad" } })] })[0]!.pause, { code: "ZEN-PLAN-02", step: "a", reason: "bad" });
});

test("status: sent back and stopped are told apart; only a waiting step of a live plan can be edited", () => {
  const s = (extra: Record<string, unknown>) => ({ ...step("a"), state: "waiting", ...extra }) as StepView;
  assert.equal(statusOf(s({ state: "running", attempt: 2 })), "sentBack");
  assert.equal(statusOf(s({ state: "running", sentBack: "tests failed" })), "sentBack");
  assert.equal(statusOf(s({ state: "running" })), "running");
  assert.equal(statusOf(s({ state: "failed", reason: "stopped" })), "stopped");
  assert.equal(statusOf(s({ state: "failed", reason: "x" })), "failed");
  const plan = (state: string) => ({ id: "op-0123abcd", state, goal: "g", title: "", steps: [] }) as unknown as PlanView;
  assert.equal(editable(plan("proposed"), s({})), true);
  assert.equal(editable(plan("done"), s({})), false);
  assert.equal(editable(plan("running"), s({ state: "running" })), false);
});

test("arrows: one per after, from the near side, flipped for right-to-left", () => {
  const a = { x: 0, y: 0, w: 100, h: 40 };
  const b = { x: 200, y: 60, w: 100, h: 40 };
  assert.equal(arrowPath(a, b, false), "M100 20C150 20 150 80 200 80");
  assert.equal(arrowPath({ ...a, x: 200 }, { ...b, x: 0 }, true), "M200 20C150 20 150 80 100 80");
  const boxes = new Map([["a", a], ["b", b]]);
  const out = arrows([step("a"), step("b", ["a"]), step("c", ["b"])] as PlanStep[], boxes, false);
  assert.deepEqual(out.map((x) => `${x.from}>${x.to}`), ["a>b"], "a card that was not measured has no arrow");
});

test("ndjson lines: asking, plan, error; anything else is skipped", () => {
  assert.deepEqual(parseLine('{"step":"asking"}'), { kind: "asking" });
  const plan = { plan: { goal: "g", steps: [step("a"), step("b", ["a"])] }, planId: "op-0123abcd", stages: [["a"], ["b"]], mode: "godmode", accepted: true };
  const l = parseLine(JSON.stringify(plan));
  assert.ok(l?.kind === "plan" && l.accepted && l.mode === "godmode" && l.planId === "op-0123abcd" && l.stages.length === 2 && l.doc.steps.length === 2);
  assert.deepEqual(parseLine('{"error":"No model","code":"no-model","connect":true}'), { kind: "error", error: "No model", code: "no-model", connect: true });
  assert.equal(parseLine("nope"), undefined);
  assert.equal(parseLine('{"plan":{"goal":"g","steps":[]},"planId":"op-0123abcd"}'), undefined);
  assert.deepEqual(lines('{"a":1}\n{"b"'), { lines: ['{"a":1}'], rest: '{"b"' });
});

test("askPlan reads a streamed answer in pieces", async () => {
  const enc = new TextEncoder();
  const plan = JSON.stringify({ plan: { goal: "g", steps: [step("a")] }, planId: "op-0123abcd", stages: [["a"]], mode: "normal", accepted: false });
  const body = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(enc.encode('{"step":"asking"}\n' + plan.slice(0, 20))); c.enqueue(enc.encode(plan.slice(20) + "\n")); c.close(); } });
  const got: string[] = [];
  const ok = await askPlan({ goal: "g" }, (l) => got.push(l.kind), new AbortController().signal, (async () => new Response(body, { status: 200 })) as typeof fetch);
  assert.equal(ok, true);
  assert.deepEqual(got, ["asking", "plan"]);
  const bad = await askPlan({ goal: "g" }, (l) => got.push(l.kind), new AbortController().signal, (async () => { throw new Error("down"); }) as typeof fetch);
  assert.equal(bad, false);
});

test("writePlan: a 409 needsConfirm carries the changes, other errors carry their sentence", async () => {
  const answer = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;
  const r = await writePlan("change", { planId: "op-0123abcd" }, answer(409, { needsConfirm: true, changes: ["step b: after changed"], error: "confirm" }));
  assert.deepEqual(r, { ok: false, status: 409, why: "confirm", needsConfirm: { changes: ["step b: after changed"] } });
  const e = await writePlan("accept", {}, answer(409, { error: "not a proposal" }));
  assert.deepEqual(e, { ok: false, status: 409, why: "not a proposal" });
  assert.deepEqual(await writePlan("stop", {}, (async () => { throw new Error("x"); }) as typeof fetch), { ok: false, status: 0 });
  const sent: string[] = [];
  await writePlan("change", { planId: "p", confirm: true }, (async (_u: unknown, init?: RequestInit) => { sent.push(String(init?.body)); return new Response("{}", { status: 200 }); }) as typeof fetch);
  assert.match(sent[0]!, /"confirm":true/);
});

test("words: English and Arabic have the same keys, every known error code has a sentence, no empty text", () => {
  assert.deepEqual(Object.keys(planAr).sort(), Object.keys(planEn).sort());
  for (const c of KNOWN_CODES) assert.ok(`plan.err.${c}` in planEn, c);
  for (const [k, v] of Object.entries(planAr)) assert.ok(v.trim() !== "", k);
  for (const k of Object.keys(planEn)) {
    const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    assert.equal(vars(planAr[k as keyof typeof planAr]), vars(planEn[k as keyof typeof planEn]), `${k}: same blanks`);
  }
});
