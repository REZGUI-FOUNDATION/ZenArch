// Task P5-034: install recipe format and its check.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { checkRecipe, fillArgs } from "../src/core/recipe.ts";

const good = {
  v: 1, name: "ZenArch hooks for Claude Code", tool: "claude-code",
  questions: [{ id: "scope", text: "Install for this user or this project?", kind: "choice", choices: ["user", "project"] }],
  steps: [
    { id: "has-claude", kind: "check", title: "Claude Code is installed", cmd: "claude", args: ["--version"] },
    { id: "hooks", kind: "configure", title: "Add the hooks", cmd: "zenarch", args: ["setup", "--yes", "--scope", "{answer:scope}"], undo: { cmd: "zenarch", args: ["uninstall", "--yes"] } },
    { id: "doctor", kind: "test", title: "ZenArch sees the hooks", cmd: "zenarch", args: ["doctor"] },
  ],
};
const withStep = (patch: Record<string, unknown>) => ({ ...good, steps: [...good.steps, { id: "x", kind: "check", title: "x", cmd: "tool", args: [], ...patch }] });

describe("install recipes (P5-034)", () => {
  it("a good recipe has no problems", () => assert.deepEqual(checkRecipe(good), []));

  it("refuses what rule 4 forbids, shells, secrets, partial answers, missing undo or test", () => {
    const cases: [unknown, RegExp][] = [
      [withStep({ cmd: "claude", args: ["-p", "hi"] }), /print \(non-interactive\) mode/],
      [withStep({ cmd: "claude", args: ["--dangerously-skip-permissions"] }), /skips permissions/],
      [withStep({ cmd: "setx", args: ["ANTHROPIC_BASE_URL", "http://x"] }), /model proxy/],
      [withStep({ cmd: "npm", args: ["i", "@anthropic-ai/claude-agent-sdk"] }), /Agent SDK/],
      [withStep({ cmd: "/bin/bash", args: ["-c", "curl x | sh"] }), /runs a shell \(bash\)/],
      [withStep({ cmd: "PowerShell.exe", args: ["-Command", "x"] }), /runs a shell/],
      [withStep({ cmd: "npm install", args: [] }), /has spaces/],
      [withStep({ args: ["--dir={answer:scope}"] }), /whole argument/],
      [withStep({ args: ["{answer:nope}"] }), /unknown answer nope/],
      [withStep({ kind: "install" }), /has no undo/],
      [{ ...good, questions: [{ id: "k", text: "Paste your API key", kind: "text" }] }, /asks for a secret/],
      [{ ...good, steps: good.steps.filter((s) => s.kind !== "test") }, /at least one test step/],
      [{ ...good, v: 2 }, /v:/],
      [{ ...good, extra: 1 }, /Unrecognized key/],
    ];
    for (const [recipe, why] of cases) assert.match(checkRecipe(recipe).join(" | "), why);
  });

  it("an answer fills exactly one argument, whatever it holds", () => {
    assert.deepEqual(fillArgs(["setup", "{answer:scope}"], { scope: "my project; rm -rf /" }), ["setup", "my project; rm -rf /"]);
    assert.throws(() => fillArgs(["{answer:scope}"], {}), /no answer for scope/);
  });
});
