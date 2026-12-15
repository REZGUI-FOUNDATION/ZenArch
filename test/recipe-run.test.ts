// Task P5-035 (board 15/12/2026, Q12): steps that change the PC wait for the human; a failed step rolls
// back in reverse; "ready" only when every step passed; every step is audited.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { runProgram, runRecipe, type PlannedStep } from "../src/core/recipe-run.ts";

const temp = () => mkdtempSync(path.join(tmpdir(), "zen-recipe-run-"));
const audit = (home: string) => readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
const recipe = {
  v: 1, name: "demo", tool: "demo",
  questions: [{ id: "folder", text: "Which folder?", kind: "text" }],
  steps: [
    { id: "has-node", kind: "check", title: "Node is there", cmd: "node", args: ["--version"] },
    { id: "add", kind: "install", title: "Install", cmd: "tool", args: ["add", "{answer:folder}"], undo: { cmd: "tool", args: ["remove", "{answer:folder}"] } },
    { id: "set", kind: "configure", title: "Configure", cmd: "tool", args: ["set"], undo: { cmd: "tool", args: ["unset"] } },
    { id: "works", kind: "test", title: "It works", cmd: "tool", args: ["test"] },
  ],
};

function fake(failAt?: string) {
  const calls: string[] = [];
  const asked: string[] = [];
  return {
    calls,
    asked,
    deps: (answer = true) => ({
      run: async (cmd: string, args: string[]) => {
        calls.push([cmd, ...args].join(" "));
        return { code: args[0] === failAt ? 3 : 0, output: "out" };
      },
      confirm: async (s: PlannedStep) => {
        asked.push(s.id);
        return answer;
      },
    }),
  };
}

describe("install recipe runner (P5-035)", () => {
  it("asks only for steps that change the PC; ready when every step passed", async () => {
    const home = temp();
    const f = fake();
    const r = await runRecipe(home, recipe, { folder: "my project" }, f.deps());
    assert.equal(r.ready, true);
    assert.deepEqual(f.asked, ["add", "set"], "check and test steps run without asking");
    assert.equal(f.calls[1], "tool add my project", "the answer is one argument");
    assert.match(audit(home), /recipe\.step.*recipe\.step.*recipe\.step.*recipe\.step.*recipe\.ready/s);
  });

  it("a failed test step rolls back in reverse and is never ready", async () => {
    const home = temp();
    const f = fake("test");
    const r = await runRecipe(home, recipe, { folder: "p" }, f.deps());
    assert.equal(r.ready, false);
    assert.deepEqual(r.undone, ["set", "add"]);
    assert.deepEqual(f.calls.slice(-2), ["tool unset", "tool remove p"]);
    assert.equal(r.steps.at(-1)?.outcome, "failed");
    assert.match(audit(home), /recipe\.undo.*recipe\.undo.*recipe\.failed/s);
  });

  it("a refused step runs nothing more and undoes nothing it did not do", async () => {
    const f = fake();
    const r = await runRecipe(temp(), recipe, { folder: "p" }, f.deps(false));
    assert.deepEqual(f.calls, ["node --version"]);
    assert.deepEqual(r.steps.map((s) => s.outcome), ["ok", "refused"]);
    assert.deepEqual(r.undone, []);
  });

  it("refuses a recipe that fails its check before anything runs", async () => {
    const f = fake();
    const bad = { ...recipe, steps: [...recipe.steps, { id: "x", kind: "test", title: "x", cmd: "claude", args: ["-p"] }] };
    await assert.rejects(runRecipe(temp(), bad, { folder: "p" }, f.deps()), /recipe refused/);
    assert.deepEqual(f.calls, []);
  });

  it("runs a real program without a shell: quotes and spaces stay one argument", async () => {
    const r = await runProgram(process.execPath, ["-e", "console.log(JSON.stringify(process.argv.slice(1)))", "a b", "'c' \"d\" $HOME;e"]);
    assert.equal(r.code, 0);
    assert.deepEqual(JSON.parse(r.output), ["a b", "'c' \"d\" $HOME;e"]);
    assert.equal((await runProgram(process.execPath, ["-e", "process.exit(4)"])).code, 4);
  });
});
