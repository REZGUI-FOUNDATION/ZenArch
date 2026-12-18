import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { stagesOf } from "../src/core/plan.ts";
import type { Plan } from "../src/core/plan.ts";
import { BUILTIN_RECIPES, blank, fill, fillRecipe, listRecipes, saveRecipe, shortGoal } from "../src/core/recipes.ts";

const home = (): string => mkdtempSync(path.join(tmpdir(), "zen-recipes-"));

test("the three built-in recipes fill into valid plans with their stages", () => {
  const h = home();
  try {
    const names = listRecipes(h).recipes.map((r) => r.id);
    assert.deepEqual(names, ["build-app", "fix-bug", "research"]);
    for (const r of BUILTIN_RECIPES) {
      const f = fill(r, "a tiny task tracker");
      assert.ok("plan" in f, JSON.stringify(f));
      assert.match(f.plan.steps[0]!.title, /tiny task tracker/);
      assert.equal(f.plan.goal, "a tiny task tracker");
    }
    const app = fillRecipe(h, "build-app", "a tiny task tracker") as { plan: Plan };
    assert.deepEqual(stagesOf(app.plan).map((c) => c.length), [1, 1, 1, 1, 1, 1]);
    assert.deepEqual(fillRecipe(h, "nope", "x"), { error: "no such recipe" });
  } finally {
    rmSync(h, { recursive: true, force: true });
  }
});

test("a saved recipe filled with new goal words gives the same plan with those words", () => {
  const h = home();
  try {
    const goal = "find why the login test fails";
    const base = (fill(BUILTIN_RECIPES[1]!, goal) as { plan: Plan }).plan;
    const r = saveRecipe(h, { name: "My bug hunt", plan: base });
    assert.ok(r.steps.every((s) => !s.title.includes("login")), "the goal words became blanks");
    assert.ok(r.steps[0]!.title.includes("{goal}"));
    assert.equal(listRecipes(h).recipes.length, 4);
    const again = fillRecipe(h, r.id, goal) as { plan: Plan };
    assert.deepEqual(again.plan, base);
    const other = fillRecipe(h, r.id, "why the export is empty") as { plan: Plan };
    assert.deepEqual(other.plan.steps.map((s) => s.id), base.steps.map((s) => s.id));
    assert.match(other.plan.steps[2]!.title, /why the export is empty/);
    assert.equal(other.plan.goal, "why the export is empty");
  } finally {
    rmSync(h, { recursive: true, force: true });
  }
});

test("blank and shortGoal are pure; bad input and a damaged file save nothing", () => {
  assert.equal(shortGoal("one two\nthree"), "one two");
  assert.ok(shortGoal("word ".repeat(40)).length <= 60);
  assert.deepEqual(blank([{ id: "a", title: "do x now", role: "build", who: { kind: "any" }, after: [], check: { kind: "file", detail: "x.txt" }, limits: { minutes: 60, attempts: 2 } }], "x")[0]!.title, "do {goal} now");
  const h = home();
  try {
    assert.throws(() => saveRecipe(h, { name: "", plan: {} }), /name/);
    assert.throws(() => saveRecipe(h, { name: "n", plan: { goal: "g", steps: [] } }), /at least 1 step/);
    mkdirSync(path.join(h, "control"), { recursive: true });
    writeFileSync(path.join(h, "control", "recipes.json"), "{ not json");
    assert.equal(listRecipes(h).damaged, true);
    assert.equal(listRecipes(h).recipes.length, 3, "the built-in ones still show");
    const plan = (fill(BUILTIN_RECIPES[2]!, "t") as { plan: Plan }).plan;
    assert.throws(() => saveRecipe(h, { name: "n", plan }));
  } finally {
    rmSync(h, { recursive: true, force: true });
  }
});
