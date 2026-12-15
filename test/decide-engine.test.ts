import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { engineAnswer } from "../src/sensors/decide.mjs";

const HOOK = path.resolve("src/sensors/decide.mjs");
const dirs: string[] = [];
const tempHome = () => {
  const dir = mkdtempSync(path.join(tmpdir(), "zenarch-decide-engine-"));
  dirs.push(dir);
  mkdirSync(path.join(dir, "control"));
  return dir;
};
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const request = (tool: string, input: object, permission_mode = "default") =>
  JSON.stringify({ session_id: "s1", cwd: "/w/site", hook_event_name: "PermissionRequest", permission_mode, tool_name: tool, tool_input: input });

describe("the decision hook asks the policy engine first (P2-036)", () => {
  it("a remembered approval allows at once, with an audit line, and no card", () => {
    const home = tempHome();
    writeFileSync(path.join(home, "control", "approvals.json"), JSON.stringify({ v: 1, approvals: [{ id: "a1", project: "site", tool: "Bash", command: "npm test" }] }));
    const r = spawnSync(process.execPath, [HOOK], { input: request("Bash", { command: "npm test" }), env: { ...process.env, ZENARCH_HOME: home, ZENARCH_DECIDE_WAIT_MS: "300" }, encoding: "utf8" });
    assert.deepEqual(JSON.parse(r.stdout), { hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: "allow" } } });
    assert.equal(existsSync(path.join(home, "decisions", "pending")), false, "no card was written");
    assert.match(readFileSync(path.join(home, "policy", "inbox.jsonl"), "utf8"), /"rule":"approval:a1"/);
  });

  it("a fixed-list case is denied, never shown as a card", () => {
    const home = tempHome();
    const r = engineAnswer(request("Read", { file_path: "/u/.claude/.credentials.json" }), home, "/u");
    assert.equal(r?.output.hookSpecificOutput.decision.behavior, "deny");
    assert.match(r?.output.hookSpecificOutput.decision.message ?? "", /^ZenArch: Refused/);
  });

  it("godmode allows; an ask goes to the card", () => {
    const home = tempHome();
    assert.equal(engineAnswer(request("Bash", { command: "npm i" }, "bypassPermissions"), home, "/u")?.output.hookSpecificOutput.decision.behavior, "allow");
    assert.equal(engineAnswer(request("Bash", { command: "npm i" }), home, "/u"), undefined);
  });

  it("fails open: bad input or a damaged deny list means the card", () => {
    const home = tempHome();
    assert.equal(engineAnswer("nope", home), undefined);
    writeFileSync(path.join(home, "control", "deny.json"), "{");
    assert.equal(engineAnswer(request("Bash", { command: "npm i" }, "bypassPermissions"), home, "/u"), undefined);
  });
});
