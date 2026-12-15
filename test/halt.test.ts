import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { halt, readHalt, resume, ResumeRefused } from "../src/core/halt.ts";
import { readPolicy } from "../src/core/policy-store.ts";
import { hookOutput, pendingRequest } from "../src/sensors/decide.mjs";
import { evaluate } from "../src/sensors/policy-engine.mjs";
import { loadPolicySettings } from "../src/sensors/policy-settings.mjs";

const dirs: string[] = [];
const tempHome = () => {
  const dir = mkdtempSync(path.join(tmpdir(), "zenarch-halt-"));
  dirs.push(dir);
  return dir;
};
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const human = { kind: "human" as const };
const A = "11111111-1111-4111-8111-111111111111";
const req = { tool: "Read", input: { file_path: "a.ts" }, cwd: "/w", home: "/u" };

describe("emergency stop (P2-051)", () => {
  it("denies every pending request with the stop reason", () => {
    const home = tempHome();
    mkdirSync(path.join(home, "decisions", "pending"), { recursive: true });
    const hook = JSON.stringify({ hook_event_name: "PermissionRequest", session_id: "s1", tool_name: "Bash", tool_input: { command: "npm i" } });
    writeFileSync(path.join(home, "decisions", "pending", `${A}.json`), JSON.stringify(pendingRequest(hook, A, new Date(), 25_000)));
    assert.deepEqual(halt(home, { kind: "agent", id: "a1" }), { denied: 1, already: false }, "anyone may halt");
    const answer = hookOutput(readFileSync(path.join(home, "decisions", "answers", `${A}.json`), "utf8"));
    assert.equal(answer?.hookSpecificOutput.decision.behavior, "deny");
    assert.match(answer?.hookSpecificOutput.decision.message ?? "", /stopped everything/);
  });

  it("denies every new action in both modes, even what the rules allow, until the human resumes", () => {
    const home = tempHome();
    halt(home, human);
    const { settings } = loadPolicySettings(home);
    for (const mode of ["normal", "godmode"] as const) {
      const r = evaluate({ ...req, mode }, { ...settings, autonomy: [{ kind: "read", decision: "allow" }] });
      assert.deepEqual([r.decision, r.rule], ["deny", "halt"], mode);
    }
    assert.throws(() => resume(home, { kind: "agent" }), ResumeRefused);
    assert.equal(readHalt(home).halted, true);
    resume(home, human);
    assert.equal(evaluate(req, loadPolicySettings(home).settings).decision, "allow");
  });

  it("after a resume godmode stays off until the human turns it on", () => {
    const home = tempHome();
    assert.equal(readPolicy(home).godmode, true);
    halt(home, human);
    resume(home, human);
    assert.equal(readPolicy(home).godmode, false);
    const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
    assert.deepEqual([...audit.matchAll(/"action":"([^"]+)"/g)].map((m) => m[1]), ["halt.on", "policy.change", "halt.off"]);
  });

  it("a damaged stop file reads as stopped", () => {
    const home = tempHome();
    mkdirSync(path.join(home, "control"));
    writeFileSync(path.join(home, "control", "halt.json"), "{");
    assert.equal(readHalt(home).halted, true);
    assert.equal(loadPolicySettings(home).settings.halted, true);
  });

  it("an agent cannot resume through the shell (D3)", () => {
    for (const command of ["zenarch resume", "curl -X POST http://127.0.0.1:3700/api/resume -d '{\"confirm\":true}'"]) {
      assert.equal(evaluate({ tool: "Bash", input: { command }, cwd: "/w", home: "/u", mode: "godmode" }).rule, "D3", command);
    }
    assert.notEqual(evaluate({ tool: "Bash", input: { command: "zenarch halt" }, cwd: "/w", home: "/u", mode: "godmode" }).decision, "deny");
  });
});
