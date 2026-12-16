import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { PolicyRefused, readPolicy, savePolicy } from "../src/core/policy-store.ts";
import { evaluate } from "../src/sensors/policy-engine.mjs";
import { loadPolicySettings, modeOf, parsePolicy } from "../src/sensors/policy-settings.mjs";

const dirs: string[] = [];
const tempHome = () => {
  const dir = mkdtempSync(path.join(tmpdir(), "zenarch-policy-"));
  dirs.push(dir);
  return dir;
};
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const human = { kind: "human" as const };

describe("modes in settings (P2-034)", () => {
  it("godmode only for bypassPermissions sessions while the human leaves it on", () => {
    const on = { v: 1 as const, state: "on" as const, since: undefined, godmode: true };
    assert.equal(modeOf("bypassPermissions", on), "godmode");
    assert.equal(modeOf("bypassPermissions", { ...on, godmode: false }), "normal");
    for (const m of ["default", "acceptEdits", "plan", "auto", undefined]) assert.equal(modeOf(m, on), "normal");
  });

  it("the mode changes what the engine allows", () => {
    const req = { tool: "Bash", input: { command: "npm i" }, cwd: "/w", home: "/u" };
    assert.equal(evaluate({ ...req, mode: modeOf("bypassPermissions", parsePolicy({ v: 1, state: "on", godmode: true })) }).decision, "allow");
    assert.equal(evaluate({ ...req, mode: modeOf("bypassPermissions", parsePolicy({ v: 1, state: "on", godmode: false })) }).decision, "ask");
  });

  it("defaults when files are missing; damaged files never widen anything", () => {
    const home = tempHome();
    assert.deepEqual(loadPolicySettings(home), { policy: { v: 1, state: "watching", since: undefined, godmode: true }, settings: { autonomy: [], approvals: [], deny: [], halted: false, stops: {} }, trusted: [], damaged: [] });
    mkdirSync(path.join(home, "control"));
    for (const name of ["policy", "autonomy", "approvals", "deny"]) writeFileSync(path.join(home, "control", `${name}.json`), "{ not json");
    const got = loadPolicySettings(home);
    assert.equal(got.policy.godmode, false);
    assert.deepEqual(got.settings, { autonomy: [], approvals: [], deny: [], halted: false, stops: {} });
    assert.deepEqual(got.damaged, ["policy", "autonomy", "approvals", "deny"]);
  });

  it("only the human changes the mode, and each change is audited", () => {
    const home = tempHome();
    assert.equal(readPolicy(home).godmode, true);
    assert.throws(() => savePolicy(home, { kind: "agent", id: "a1" }, { godmode: true }), PolicyRefused);
    assert.equal(savePolicy(home, human, { godmode: false }).godmode, false);
    assert.equal(loadPolicySettings(home).policy.godmode, false, "the hook reads the same file");
    const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
    assert.deepEqual([...audit.matchAll(/"action":"([^"]+)"/g)].map((m) => m[1]), ["policy.refused", "policy.change"]);
    assert.match(audit, /"after":"state watching, godmode off"/);
    assert.throws(() => savePolicy(home, human, { state: "maybe" as never }), /invalid/);
  });
});
