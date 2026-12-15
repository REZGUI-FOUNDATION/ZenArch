// Task P5-037: the install wizard's pure view of /api/recipes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { commandLine, parseWizard, stage, stepState } from "../ui/src/lib/wizard.ts";

const recipe = { id: "claude-code", name: "Claude Code hooks", tool: "claude-code", questions: [], steps: [
  { id: "found", kind: "check", title: "ZenArch answers", cmd: "zenarch", args: ["--version"] },
  { id: "sensors", kind: "configure", title: "Install the sensors", cmd: "zenarch", args: ["setup", "--yes"], undo: { cmd: "zenarch", args: ["setup", "--remove", "--yes"] } },
  { id: "check", kind: "test", title: "Sensors in place", cmd: "zenarch", args: ["setup", "--check"] },
] };

test("wizard: parses recipes and drops what does not parse", () => {
  const v = parseWizard({ recipes: [recipe, { id: 1 }, { ...recipe, id: "x", steps: [{ id: "a" }] }], run: null });
  assert.equal(v.recipes.length, 2);
  assert.equal(v.recipes[0]!.steps[1]!.undo?.args.join(" "), "setup --remove --yes");
  assert.equal(v.recipes[1]!.steps.length, 0, "a step with no command is dropped");
  assert.equal(v.run, undefined);
  assert.deepEqual(parseWizard("nope"), { recipes: [] });
});

test("wizard: stages follow the server's run; ready only when the result says ready", () => {
  assert.equal(stage(undefined), "idle");
  const running = parseWizard({ recipes: [recipe], run: { recipe: "claude-code", steps: [{ id: "found", outcome: "ok", code: 0 }] } }).run;
  assert.equal(stage(running), "running");
  assert.equal(stepState("found", running), "ok");
  assert.equal(stepState("sensors", running), "pending");
  const waiting = parseWizard({ recipes: [recipe], run: { recipe: "claude-code", steps: [], waiting: { id: "sensors" } } }).run;
  assert.equal(stage(waiting), "waiting");
  assert.equal(stepState("sensors", waiting), "waiting");
  const failed = parseWizard({ recipes: [], run: { recipe: "claude-code", steps: [], result: { ready: false, steps: [{ id: "sensors", outcome: "ok" }, { id: "check", outcome: "failed", code: 1 }], undone: ["sensors"] } } }).run;
  assert.equal(stage(failed), "failed");
  assert.equal(stepState("sensors", failed), "undone");
  assert.equal(stepState("check", failed), "failed");
  assert.equal(stepState("found", failed), "skipped", "a step that never ran after the run ended");
  assert.equal(stage(parseWizard({ recipes: [], run: { recipe: "r", steps: [], error: "boom" } }).run), "failed");
  assert.equal(stage(parseWizard({ recipes: [], run: { recipe: "r", steps: [], result: { ready: true, steps: [], undone: [] } } }).run), "ready");
});

test("wizard: the command line shows every argument, quoting the odd ones", () => {
  assert.equal(commandLine({ cmd: "zenarch", args: ["setup", "--yes"] }), "zenarch setup --yes");
  assert.equal(commandLine({ cmd: "x", args: ["a b", "c;d"] }), 'x "a b" "c;d"');
});
