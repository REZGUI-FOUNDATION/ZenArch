import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { saveSettings } from "../src/core/local-model.ts";
import { jsonOf, planFacts, planGoal, planningTurns, plansPage } from "../src/core/planner.ts";
import { fakeGateway, done, sse, text } from "./assistant-fake.ts";

const good = { goal: "tiny app", steps: [{ id: "s1", title: "design it", role: "design", after: [], check: { kind: "human", detail: "" } }, { id: "s2", title: "build it", role: "build", who: { kind: "agent", id: "session:a1" }, after: ["s1"], check: { kind: "tests", detail: "" } }] };
const home = (): string => mkdtempSync(path.join(tmpdir(), "zen-planner-"));
const facts = (h: string) => planFacts(h, [{ id: "session:a1", name: "Ana", mayLead: true }]);

test("jsonOf takes a fenced block or the braces", () => {
  assert.deepEqual(jsonOf("here:\n```json\n{\"a\":1}\n```\nbye"), { a: 1 });
  assert.deepEqual(jsonOf("Sure {\"a\":{\"b\":2}} ok"), { a: { b: 2 } });
  assert.throws(() => jsonOf("nothing"));
});

test("the request carries the goal, the handbook page and the facts only as counts and names", () => {
  const h = home();
  try {
    const turns = planningTurns("make a blog", facts(h));
    assert.equal(turns[1]!.content, "make a blog");
    const system = String(turns[0]!.content);
    assert.match(system, /session:a1 \(Ana, may lead\)/);
    assert.match(system, /Lead cap: 1/);
    assert.match(plansPage(), /Plan it/);
    assert.match(system, /A plan is a list of steps/);
    assert.match(system, /in the language of the goal/, "an Arabic goal gets Arabic steps (board trial 18/12)");
  } finally {
    rmSync(h, { recursive: true, force: true });
  }
});

test("a fake gateway gives a plan inside a fenced block; a bad first answer is asked again once with the errors", async () => {
  const h = home();
  const gw = await fakeGateway((req, res, n) => {
    sse(res);
    text(res, n === 1 ? "```json\n" + JSON.stringify({ ...good, steps: [{ ...good.steps[0], after: ["s9"] }] }) + "\n```" : "```json\n" + JSON.stringify(good) + "\n```");
    done(res);
  });
  try {
    saveSettings(h, { endpoint: gw.url, enabled: true, model: "m" });
    const r = await planGoal(h, "build a tiny app", { facts: facts(h) });
    assert.ok("plan" in r, JSON.stringify(r));
    assert.equal(r.plan.steps.length, 2);
    assert.equal(gw.posts.length, 2);
    const second = JSON.stringify(gw.posts[1]!.json["messages"]);
    assert.match(second, /s9 is not an earlier step/);
  } finally {
    await gw.close();
    rmSync(h, { recursive: true, force: true });
  }
});

test("two bad answers give ZEN-PLAN-01; an unknown agent id is refused", async () => {
  const h = home();
  const gw = await fakeGateway((req, res) => {
    sse(res);
    text(res, JSON.stringify({ ...good, steps: [{ ...good.steps[1], who: { kind: "agent", id: "session:nobody" } }] }));
    done(res);
  });
  try {
    saveSettings(h, { endpoint: gw.url, enabled: true, model: "m" });
    const r = await planGoal(h, "build", { facts: facts(h) });
    assert.ok("error" in r);
    assert.equal(r.code, "ZEN-PLAN-01");
    assert.match(r.error, /not a known agent/);
    assert.equal(gw.posts.length, 2, "one retry only");
  } finally {
    await gw.close();
    rmSync(h, { recursive: true, force: true });
  }
});

test("no model connected is a clear error with the connect action; a goal that holds a secret is not sent", async () => {
  const h = home();
  try {
    const r = await planGoal(h, "build", { facts: facts(h) });
    assert.ok("error" in r);
    assert.equal(r.code, "no-model");
    assert.equal(r.connect, true);
    let called = 0;
    const held = await planGoal(h, "use the key sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789ABCDEF", { facts: facts(h), complete: async () => { called++; return "{}"; } });
    assert.ok("error" in held && held.code === "held", JSON.stringify(held));
    assert.equal(called, 0);
  } finally {
    rmSync(h, { recursive: true, force: true });
  }
});
