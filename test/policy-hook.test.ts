import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { decide } from "../src/sensors/policy.mjs";

const HOOK = path.resolve("src/sensors/policy.mjs");
const dirs: string[] = [];
const tempHome = (state?: "on" | "watching") => {
  const dir = mkdtempSync(path.join(tmpdir(), "zenarch-policy-hook-"));
  dirs.push(dir);
  if (state) {
    mkdirSync(path.join(dir, "control"));
    writeFileSync(path.join(dir, "control", "policy.json"), JSON.stringify({ v: 1, state, godmode: true }));
  }
  return dir;
};
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const call = (tool: string, input: object, permission_mode = "default") =>
  JSON.stringify({ session_id: "s1", cwd: "/w/site", hook_event_name: "PreToolUse", permission_mode, tool_name: tool, tool_input: input });
const run = (home: string, input: string) => {
  const r = spawnSync(process.execPath, [HOOK], { input, env: { ...process.env, ZENARCH_HOME: home }, encoding: "utf8" });
  return { code: r.status, out: r.stdout.trim() === "" ? undefined : JSON.parse(r.stdout) };
};

describe("policy hook (P2-110)", () => {
  it("denies a fixed-list case in godmode, with the reason, and writes an inbox line without the command", () => {
    const home = tempHome("on");
    const r = run(home, call("Bash", { command: "cat ~/.claude/.credentials.json" }, "bypassPermissions"));
    assert.equal(r.code, 0);
    assert.equal(r.out.hookSpecificOutput.permissionDecision, "deny");
    assert.match(r.out.hookSpecificOutput.permissionDecisionReason, /^ZenArch: Refused: reads, copies or sends the sign-in file/);
    const inbox = readFileSync(path.join(home, "policy", "inbox.jsonl"), "utf8");
    assert.match(inbox, /"rule":"D1"/);
    assert.doesNotMatch(inbox, /credentials/);
  });

  it("never prints allow; prints nothing when the agent tool's own flow should decide", () => {
    const home = tempHome("on");
    for (const [tool, input] of [["Read", { file_path: "a" }], ["Bash", { command: "npm test" }], ["Edit", { file_path: "a.ts" }]] as const) {
      assert.equal(run(home, call(tool, input)).out, undefined, tool);
    }
  });

  it("asks for L3 in normal mode and for settings changes in godmode", () => {
    const home = tempHome("on");
    assert.equal(run(home, call("Bash", { command: "git push --force" })).out.hookSpecificOutput.permissionDecision, "ask");
    assert.equal(run(home, call("Bash", { command: "git push --force" }, "bypassPermissions")).out, undefined, "godmode allows by staying silent");
    assert.equal(run(home, call("Edit", { file_path: "~/.claude/settings.json" }, "bypassPermissions")).out.hookSpecificOutput.permissionDecision, "ask");
  });

  it("while watching, asks are only counted; denies still hold", () => {
    const home = tempHome();
    assert.equal(run(home, call("Bash", { command: "git push --force" })).out, undefined);
    assert.match(readFileSync(path.join(home, "policy", "inbox.jsonl"), "utf8"), /"decision":"ask".*"counted":true/);
    assert.equal(run(home, call("Bash", { command: "rm -rf ~" })).out.hookSpecificOutput.permissionDecision, "deny");
  });

  it("fails closed: bad input is denied with a clear reason", () => {
    const home = tempHome("on");
    for (const input of ["not json", JSON.stringify({ hook_event_name: "PostToolUse" })]) {
      const r = run(home, input);
      assert.equal(r.code, 0);
      assert.equal(r.out.hookSpecificOutput.permissionDecision, "deny");
      assert.match(r.out.hookSpecificOutput.permissionDecisionReason, /could not check this action/);
    }
  });

  it("a damaged personal deny list makes every action ask", () => {
    const home = tempHome("on");
    writeFileSync(path.join(home, "control", "deny.json"), "{");
    assert.equal(decide(call("Read", { file_path: "a" }), { data: home }).output?.hookSpecificOutput.permissionDecision, "ask");
  });
});
