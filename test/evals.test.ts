import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { checkSet, readEvals, saveEvalSet } from "../src/core/evals.ts";

const human = { kind: "human" as const };
const set = { name: "Blog", folder: "/tmp/blog-eval", tasks: [{ id: "e1", title: "Add a page", goal: "Add an about page.", kind: "docs", checks: [{ kind: "test-ran" }, { kind: "file-contains", path: "about.md", text: "About" }] }] };

test("the human saves and deletes a set; the audit keeps the id, never a goal", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-evals-"));
  try {
    saveEvalSet(home, human, "blog", set);
    assert.deepEqual(readEvals(home), { blog: set });
    saveEvalSet(home, human, "blog", null);
    assert.deepEqual(readEvals(home), {});
    const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
    assert.equal(audit.match(/"action":"eval.change"/g)?.length, 2);
    assert.doesNotMatch(audit, /about page/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("an agent source, a bad id and a bad set are refused and write nothing", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-evals-"));
  try {
    assert.throws(() => saveEvalSet(home, { kind: "agent", id: "a" }, "blog", set), /only the human/);
    assert.throws(() => saveEvalSet(home, human, "../x", set), /set id/);
    assert.throws(() => saveEvalSet(home, human, "blog", null), /no set/);
    assert.equal(existsSync(path.join(home, "control", "evals.json")), false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a set checks its tasks and paths (pure)", () => {
  const task = set.tasks[0]!;
  const bad = (tasks: unknown[]) => checkSet({ ...set, tasks });
  assert.match((bad([]) as { error: string }).error, /1 to 50 tasks/);
  assert.match((bad([{ ...task, checks: [{ kind: "file-exists", path: "../out" }] }]) as { error: string }).error, /task 1 needs/);
  assert.match((bad([{ ...task, checks: [{ kind: "ask-a-model" }] }]) as { error: string }).error, /task 1 needs/);
  assert.match((bad([task, task]) as { error: string }).error, /unique/);
  assert.match((checkSet({ ...set, name: "" }) as { error: string }).error, /name/);
});
