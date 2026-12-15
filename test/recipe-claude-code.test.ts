// Task P5-036: the first install recipe does what `zenarch setup` does, through the recipe runner.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { checkRecipe } from "../src/core/recipe.ts";
import { runRecipe } from "../src/core/recipe-run.ts";

const recipe: unknown = JSON.parse(readFileSync(new URL("../src/adapters/claude-code/recipe.json", import.meta.url), "utf8"));
const cli = fileURLToPath(new URL("../src/cli/zenarch.ts", import.meta.url));

// "zenarch" runs this checkout's CLI; setup steps get a temporary settings file instead of the user's.
function runner(settings: string) {
  return async (cmd: string, args: string[]) => {
    assert.equal(cmd, "zenarch");
    const extra = args[0] === "setup" ? ["--settings", settings] : [];
    const r = spawnSync(process.execPath, [cli, ...args, ...extra], { encoding: "utf8" });
    return { code: r.status ?? 1, output: `${r.stdout}${r.stderr}` };
  };
}

describe("Claude Code sensors recipe (P5-036)", () => {
  it("passes the recipe check", () => assert.deepEqual(checkRecipe(recipe), []));

  it("installs the sensors after the confirm, and its test step sees them", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "zen-recipe-cc-"));
    const settings = path.join(dir, "settings.json");
    writeFileSync(settings, '{"model":"opus"}');
    const r = await runRecipe(dir, recipe, {}, { run: runner(settings), confirm: async (s) => s.id === "sensors" });
    assert.equal(r.ready, true, JSON.stringify(r.steps));
    assert.ok(JSON.parse(readFileSync(settings, "utf8")).hooks.Stop);
  });

  it("refusing the change leaves the settings as they were and is not ready", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "zen-recipe-cc-"));
    const settings = path.join(dir, "settings.json");
    writeFileSync(settings, '{"model":"opus"}');
    const r = await runRecipe(dir, recipe, {}, { run: runner(settings), confirm: async () => false });
    assert.equal(r.ready, false);
    assert.equal(readFileSync(settings, "utf8"), '{"model":"opus"}');
    assert.equal((await runner(settings)("zenarch", ["setup", "--check"])).code, 1, "--check sees the sensors missing");
  });
});
