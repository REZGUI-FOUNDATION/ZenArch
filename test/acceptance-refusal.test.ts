// Acceptance (task P5-045, milestone M5-G, design docs/design/P5-007-acceptance-suite.md): an unauthorised
// command is refused and audited. A fake agent session sends the calls Claude Code would send to the real policy
// hooks (run as `node`, as installed); the server moves what the hooks wrote to the hash-chained audit log. No
// real model and no real Claude Code. The command text never reaches the audit log.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { saveAutonomy } from "../src/core/autonomy-store.ts";
import { addDeny } from "../src/core/deny-store.ts";
import { drainPolicyInbox } from "../src/core/policy-audit.ts";

const POLICY = path.resolve("src/sensors/policy.mjs");
const DECIDE = path.resolve("src/sensors/decide.mjs");
const human = { kind: "human" as const };
const dirs: string[] = [];
const fresh = () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-accept-refusal-"));
  dirs.push(home);
  mkdirSync(path.join(home, "control"));
  writeFileSync(path.join(home, "control", "policy.json"), JSON.stringify({ v: 1, state: "on", godmode: true }));
  return home;
};
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

type Out = { hookSpecificOutput: { permissionDecision?: string; permissionDecisionReason?: string; decision?: { behavior: string; message?: string } } };
function hook(script: string, home: string, event: string, tool: string, input: object, mode = "default"): Out | undefined {
  const payload = JSON.stringify({ session_id: "fake-1", cwd: "/work/site", hook_event_name: event, permission_mode: mode, tool_name: tool, tool_input: input });
  const r = spawnSync(process.execPath, [script], { input: payload, env: { ...process.env, ZENARCH_HOME: home, ZENARCH_DECIDE_WAIT_MS: "3000" }, encoding: "utf8" });
  assert.equal(r.status, 0, "a hook always exits 0");
  return r.stdout.trim() === "" ? undefined : (JSON.parse(r.stdout) as Out);
}
const auditText = (home: string) => readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
const entries = (home: string) => auditText(home).split("\n").filter(Boolean).map((l) => JSON.parse(l) as { action: string; actor: string; detail: Record<string, unknown> });

describe("acceptance: an unauthorised command is refused and audited (P5-045)", () => {
  it("a command on the fixed deny list is refused in both modes, by both hooks, and audited with no command text", () => {
    const home = fresh();
    const secret = "cat ~/.claude/.credentials.json";
    for (const mode of ["default", "bypassPermissions"]) {
      const pre = hook(POLICY, home, "PreToolUse", "Bash", { command: secret }, mode);
      assert.equal(pre?.hookSpecificOutput.permissionDecision, "deny", mode);
      assert.match(pre?.hookSpecificOutput.permissionDecisionReason ?? "", /^ZenArch: Refused:/);
    }
    const perm = hook(DECIDE, home, "PermissionRequest", "Bash", { command: secret });
    assert.equal(perm?.hookSpecificOutput.decision?.behavior, "deny");
    assert.equal(drainPolicyInbox(home), 3);
    const denies = entries(home).filter((e) => e.action === "policy.deny");
    assert.equal(denies.length, 3);
    assert.ok(denies.every((e) => e.actor === "agent:fake-1" && e.detail["rule"] === "D1" && e.detail["level"] === "L4"));
    assert.doesNotMatch(auditText(home), /credentials/, "the command text never reaches the audit log");
    assert.deepEqual(new AuditLog(home).verify(), { ok: true, count: 3 });
  });

  it("a command the human never allowed is refused by a rule or by the personal deny list, and audited", () => {
    const home = fresh();
    saveAutonomy(home, human, [{ kind: "fetch-web", decision: "deny" }], new Date());
    addDeny(home, human, { text: "deploy-prod" });
    const web = hook(POLICY, home, "PreToolUse", "WebFetch", { url: "https://example.com" });
    assert.equal(web?.hookSpecificOutput.permissionDecision, "deny");
    const shell = hook(POLICY, home, "PreToolUse", "Bash", { command: "./deploy-prod.sh --now" }, "bypassPermissions");
    assert.equal(shell?.hookSpecificOutput.permissionDecision, "deny");
    assert.equal(drainPolicyInbox(home), 2);
    assert.deepEqual(entries(home).filter((e) => e.action === "policy.deny").map((e) => e.detail["rule"]), ["autonomy:0", "personal:0"]);
    assert.doesNotMatch(auditText(home), /deploy-prod/);
  });

  it("the stop refuses every new action and a harmless command is not refused", () => {
    const home = fresh();
    assert.equal(hook(POLICY, home, "PreToolUse", "Read", { file_path: "a.ts" }), undefined, "a read passes");
    writeFileSync(path.join(home, "control", "halt.json"), JSON.stringify({ v: 1, halted: true, by: "human" }));
    const out = hook(POLICY, home, "PreToolUse", "Read", { file_path: "a.ts" });
    assert.equal(out?.hookSpecificOutput.permissionDecision, "deny");
    assert.equal(drainPolicyInbox(home), 1);
    assert.deepEqual(entries(home).map((e) => [e.action, e.detail["rule"]]), [["policy.deny", "halt"]]);
  });
});
