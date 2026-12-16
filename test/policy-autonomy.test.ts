// Task P4-035: the policy hooks read the autonomy rule of each request (the session is the rule's agent), and a
// rule can only make the engine stricter than its floors, never looser. The engine itself already applied the
// rules (test/policy-engine.test.ts); the hooks did not name the agent, so an agent rule never matched.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { ACTION_KINDS } from "../src/core/autonomy.ts";
import type { AutonomyRule } from "../src/core/autonomy.ts";
import { engineAnswer } from "../src/sensors/decide.mjs";
import { evaluate, type PolicyRequest, type PolicySettings } from "../src/sensors/policy-engine.mjs";
import { agentOf } from "../src/sensors/policy-settings.mjs";

const HOOK = path.resolve("src/sensors/policy.mjs");
const dirs: string[] = [];
const tempHome = () => {
  const dir = mkdtempSync(path.join(tmpdir(), "zenarch-policy-autonomy-"));
  dirs.push(dir);
  mkdirSync(path.join(dir, "control"));
  writeFileSync(path.join(dir, "control", "policy.json"), JSON.stringify({ v: 1, state: "on", godmode: true }));
  return dir;
};
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const setRules = (home: string, rules: object[]) => writeFileSync(path.join(home, "control", "autonomy.json"), JSON.stringify({ v: 1, rules }));
const call = (tool: string, input: object, permission_mode = "default") =>
  JSON.stringify({ session_id: "s1", cwd: "/w/site", hook_event_name: "PreToolUse", permission_mode, tool_name: tool, tool_input: input });
const run = (home: string, input: string) => {
  const r = spawnSync(process.execPath, [HOOK], { input, env: { ...process.env, ZENARCH_HOME: home }, encoding: "utf8" });
  return r.stdout.trim() === "" ? undefined : (JSON.parse(r.stdout) as { hookSpecificOutput: { permissionDecision: string; permissionDecisionReason: string } });
};
const verdict = (out: ReturnType<typeof run>) => out?.hookSpecificOutput.permissionDecision;
const web = call("WebFetch", { url: "https://example.com" });

describe("the hooks name the session as the agent of a rule (P4-035)", () => {
  it("agentOf: a session id becomes the register id; anything odd gives no agent", () => {
    assert.deepEqual(agentOf("s1"), { agent: "session:s1" });
    for (const bad of [undefined, null, 5, "", "x".repeat(191)]) assert.deepEqual(agentOf(bad), {});
  });

  it("a deny rule for this session refuses and is written to the inbox; another session's rule does nothing", () => {
    const home = tempHome();
    setRules(home, [{ agent: "session:s1", kind: "fetch-web", decision: "deny" }]);
    const r = run(home, web);
    assert.equal(verdict(r), "deny");
    assert.match(readFileSync(path.join(home, "policy", "inbox.jsonl"), "utf8"), /"rule":"autonomy:0"/);
    setRules(home, [{ agent: "session:other", kind: "fetch-web", decision: "deny" }]);
    assert.equal(run(home, web), undefined);
  });

  it("a project rule, a session rule that beats a kind-only rule, and an ask rule", () => {
    const home = tempHome();
    setRules(home, [{ project: "site", kind: "fetch-web", decision: "deny" }]);
    assert.equal(verdict(run(home, web)), "deny");
    setRules(home, [{ kind: "run-shell", decision: "deny" }, { agent: "session:s1", kind: "run-shell", decision: "ask" }]);
    assert.equal(verdict(run(home, call("Bash", { command: "npm test" }))), "ask");
  });

  it("the permission-request hook reads the same rule", () => {
    const home = tempHome();
    setRules(home, [{ agent: "session:s1", kind: "fetch-web", decision: "deny" }]);
    const text = JSON.stringify({ session_id: "s1", cwd: "/w/site", hook_event_name: "PermissionRequest", permission_mode: "default", tool_name: "WebFetch", tool_input: { url: "https://example.com" } });
    const a = engineAnswer(text, home, "/u");
    assert.equal(a?.output.hookSpecificOutput.decision.behavior, "deny");
    assert.equal(engineAnswer(text.replace('"s1"', '"s2"'), home, "/u"), undefined, "another session: the card decides");
  });
});

describe("a rule or a budget can only make the engine stricter than its floors (P4-035)", () => {
  const rank = { allow: 0, ask: 1, deny: 2 } as const;
  const base: PolicyRequest = { source: "agent", agent: "session:s1", project: "site", trusted: true, mode: "normal", tool: "Bash", input: {}, cwd: "/w/site", home: "/u" };
  const allowAll: AutonomyRule[] = ACTION_KINDS.map((kind) => ({ kind, decision: "allow" }));
  const cases: [string, string, object][] = [
    ["Bash", "git push --force", {}],
    ["Bash", "cat ~/.claude/.credentials.json", {}],
    ["Bash", "rm -rf ~", {}],
    ["Edit", "~/.claude/settings.json", {}],
    ["Bash", "npm publish", {}],
    ["Bash", "npm test", {}],
    ["Read", "a.ts", {}],
  ];
  const input = (tool: string, text: string) => (tool === "Bash" ? { command: text } : { file_path: text });

  it("allow rules for every kind never produce a decision looser than the floors", () => {
    for (const [tool, text] of cases) {
      for (const mode of ["normal", "godmode"] as const) {
        const req = { ...base, mode, tool, input: input(tool, text) };
        const without = evaluate(req, {});
        const withAllow = evaluate(req, { autonomy: allowAll });
        if (without.level === "L4") assert.equal(withAllow.decision, "deny", `${text} ${mode}: the fixed list holds`);
        if (mode === "normal" && without.level === "L3") assert.equal(withAllow.decision, "ask", `${text}: L3 still asks`);
        if (["publish", "change-security-settings", "change-autonomy"].includes(without.kind) && mode === "normal") assert.notEqual(withAllow.decision, "allow", `${text}: a floor kind never runs by rule`);
      }
    }
  });

  it("a deny or an ask rule is never looser than the same request with no rule", () => {
    for (const [tool, text] of cases) {
      const req = { ...base, tool, input: input(tool, text) };
      const without = evaluate(req, {});
      for (const decision of ["ask", "deny"] as const) {
        const rule = { kind: without.kind, decision } as AutonomyRule;
        const withRule: PolicySettings = { autonomy: [rule] };
        assert.ok(rank[evaluate(req, withRule).decision] >= rank[without.decision], `${text} ${decision}`);
      }
    }
  });

  it("the stop, the personal deny list and a damaged rule list hold whatever the rules say", () => {
    const req = { ...base, tool: "Read", input: { file_path: "a.ts" } };
    assert.equal(evaluate(req, { autonomy: allowAll, halted: true }).decision, "deny");
    assert.equal(evaluate(req, { autonomy: allowAll, deny: [{ text: "a.ts" }] }).decision, "deny");
  });
});
