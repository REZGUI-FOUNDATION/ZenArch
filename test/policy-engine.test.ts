import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { AutonomyRule } from "../src/core/autonomy.ts";
import { DENY_LIST } from "../src/sensors/deny-list.mjs";
import { commandText, evaluate, type PolicyRequest, type PolicySettings } from "../src/sensors/policy-engine.mjs";

const base = { cwd: "/w/site", home: "/u", project: "site", trusted: true, agent: "builder", source: "agent" } as const;
const ask = (tool: string, input: object, extra: Partial<PolicyRequest> = {}, settings: PolicySettings = {}) =>
  evaluate({ ...base, mode: "normal", tool, input, ...extra }, settings);

describe("policy engine (P2-032)", () => {
  it("the default table: reads allowed, edits allowed in trusted projects, everything else asks", () => {
    assert.equal(ask("Read", { file_path: "a.ts" }).decision, "allow");
    assert.equal(ask("Edit", { file_path: "a.ts" }).decision, "allow");
    const untrusted = ask("Edit", { file_path: "a.ts" }, { trusted: false });
    assert.equal(untrusted.decision, "ask");
    assert.equal(untrusted.level, "L1");
    assert.equal(ask("Bash", { command: "npm test" }).decision, "ask");
    assert.equal(ask("WebFetch", { url: "https://example.com" }).decision, "ask");
  });

  it("returns decision, level, kind, rule and why", () => {
    assert.deepEqual(ask("Bash", { command: "git push" }), { decision: "ask", level: "L2", kind: "git-push", rule: "mode:normal", why: "Asks: pushes to a remote." });
  });

  it("normal mode: L3 always asks, even with an allow rule or a remembered approval", () => {
    const rules: AutonomyRule[] = [{ kind: "git-push", decision: "allow" }];
    const approvals = [{ id: "a1", project: "site", tool: "Bash", command: "git push -f" }];
    const r = ask("Bash", { command: "git push -f" }, {}, { autonomy: rules, approvals });
    assert.equal(r.decision, "ask");
    assert.equal(r.level, "L3");
  });

  it("a remembered approval allows only the same command in the same project", () => {
    const approvals = [{ id: "a1", project: "site", tool: "Bash", command: "npm test" }];
    assert.deepEqual(ask("Bash", { command: "npm test" }, {}, { approvals }).rule, "approval:a1");
    assert.equal(ask("Bash", { command: "npm test -- x" }, {}, { approvals }).decision, "ask");
    assert.equal(ask("Bash", { command: "npm test" }, { project: "other" }, { approvals }).decision, "ask");
  });

  it("autonomy rules decide after the approvals, with their floors", () => {
    const autonomy: AutonomyRule[] = [{ kind: "run-shell", decision: "allow" }, { kind: "publish", decision: "allow" }, { kind: "read", agent: "builder", decision: "ask" }];
    assert.deepEqual(ask("Bash", { command: "npm test" }, {}, { autonomy }).rule, "autonomy:0");
    assert.equal(ask("Bash", { command: "npm publish" }, {}, { autonomy }).decision, "ask", "publish never below ask in normal mode");
    assert.equal(ask("Read", { file_path: "a" }, {}, { autonomy }).decision, "ask");
  });

  it("the personal deny list and an autonomy deny refuse in both modes", () => {
    for (const mode of ["normal", "godmode"] as const) {
      const p = ask("Bash", { command: "terraform destroy" }, { mode }, { deny: [{ text: "terraform destroy" }] });
      assert.deepEqual([p.decision, p.rule], ["deny", "personal:0"], mode);
      const a = ask("WebFetch", { url: "https://x.example" }, { mode }, { autonomy: [{ kind: "fetch-web", decision: "deny" }] });
      assert.deepEqual([a.decision, a.rule], ["deny", "autonomy:0"], mode);
    }
    assert.equal(ask("Bash", { command: "ls" }, {}, { deny: [{ tool: "PowerShell", text: "ls" }] }).decision, "allow", "a named tool must match");
  });

  it("godmode allows all but spending money and changing permissions, hooks or autonomy", () => {
    const g = { mode: "godmode" } as const;
    assert.equal(ask("Bash", { command: "git push --force" }, g).decision, "allow");
    assert.equal(ask("Bash", { command: "npm publish" }, g).decision, "allow", "the publish floor does not hold in godmode");
    assert.equal(ask("Edit", { file_path: "~/.claude/settings.json", old_string: "a", new_string: "b" }, g).decision, "ask");
    assert.equal(ask("mcp__shop__buy", {}, g, { spend: ["mcp__shop__buy"] }).decision, "ask");
    assert.equal(ask("mcp__stripe__create_payment_intent", {}, g, {}).decision, "ask", "with no list: by its name");
  });

  it("the fixed list comes first and wins over every setting", () => {
    const settings: PolicySettings = { autonomy: [{ kind: "read", decision: "allow" }], approvals: [{ id: "x", project: "site", tool: "Read", command: "~/.claude/.credentials.json" }] };
    const r = ask("Read", { file_path: "~/.claude/.credentials.json" }, { mode: "godmode" }, settings);
    assert.deepEqual([r.decision, r.level, r.rule], ["deny", "L4", "D1"]);
  });

  it("the fixed list has six cases in order; D6 matches nothing yet", () => {
    assert.deepEqual(DENY_LIST.map((c) => c.id), ["D1", "D2", "D3", "D4", "D5", "D6"]);
    assert.equal(DENY_LIST[5]?.match({}), false);
  });

  it("work on code that names these files is not refused", () => {
    for (const command of ["grep -rn .claude/.credentials.json src", "rg /api/decisions/answer docs", "grep -- --dangerously-skip-permissions AGENTS.md", "cat ~/.zenarch/audit/2026-12-15.jsonl", "ls ~/.zenarch/control"]) {
      assert.notEqual(ask("Bash", { command }).decision, "deny", command);
    }
    assert.notEqual(ask("Write", { file_path: "test/a.test.ts", content: "~/.claude/.credentials.json /api/autonomy disableAllHooks" }).decision, "deny");
  });

  it("commandText picks the command, path, address or query", () => {
    assert.equal(commandText("Bash", { command: "ls" }), "ls");
    assert.equal(commandText("WebFetch", { url: "https://a" }), "https://a");
    assert.equal(commandText("mcp__x", { a: 1 }), '{"a":1}');
    assert.equal(commandText("X", null), "");
  });
});
