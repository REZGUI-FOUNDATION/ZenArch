import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";

import { hookOutput, pendingRequest, waitMs } from "../src/sensors/decide.mjs";

const HOOK = path.resolve("src/sensors/decide.mjs");
const dirs: string[] = [];
function tempHome(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "zenarch-decide-"));
  dirs.push(dir);
  return dir;
}
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

// Built at run time so no secret-looking literal is committed.
const fakeKey = "sk-" + "ant-" + "a1B2c3D4e5".repeat(5);
const request = (extra: object = {}) =>
  JSON.stringify({ session_id: "s1", cwd: "/w", hook_event_name: "PermissionRequest", tool_name: "Bash", tool_input: { command: `curl -H "x: ${fakeKey}"` }, ...extra });

/** Run the hook; when `answer` is given, write it as soon as the pending file appears. */
function runHook(home: string, input: string, waitMsText: string, answer?: string): Promise<{ code: number | null; stdout: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [HOOK], { env: { ...process.env, ZENARCH_HOME: home, ZENARCH_DECIDE_WAIT_MS: waitMsText } });
    let stdout = "";
    child.stdout.on("data", (d) => (stdout += d));
    const timer = setInterval(() => {
      const dir = path.join(home, "decisions", "pending");
      const file = existsSync(dir) ? readdirSync(dir).find((f) => f.endsWith(".json")) : undefined;
      if (answer === undefined || file === undefined) return;
      writeFileSync(path.join(home, "decisions", "answers", file), answer);
      clearInterval(timer);
    }, 20);
    child.on("close", (code) => {
      clearInterval(timer);
      resolve({ code, stdout });
    });
    child.stdin.end(input);
  });
}

describe("decision hook helpers", () => {
  test("waitMs reads the env, caps it and falls back on bad values", () => {
    assert.equal(waitMs({}), 25_000);
    assert.equal(waitMs({ ZENARCH_DECIDE_WAIT_MS: "0" }), 0);
    assert.equal(waitMs({ ZENARCH_DECIDE_WAIT_MS: "999999" }), 120_000);
    assert.equal(waitMs({ ZENARCH_DECIDE_WAIT_MS: "-5" }), 25_000);
  });

  test("pendingRequest keeps PermissionRequest only and redacts secrets", () => {
    assert.equal(pendingRequest(JSON.stringify({ hook_event_name: "PreToolUse" }), "i"), undefined);
    assert.equal(pendingRequest("not json", "i"), undefined);
    const rec = pendingRequest(request(), "i", new Date("2026-12-14T00:00:00Z"), 1000)!;
    assert.equal(rec.tool_name, "Bash");
    assert.equal(rec.expires, "2026-12-14T00:00:01.000Z");
    assert.ok(!JSON.stringify(rec).includes(fakeKey));
  });

  test("hookOutput passes a clean allow or deny and nothing else", () => {
    assert.deepEqual(hookOutput('{"behavior":"allow","updatedPermissions":[{"type":"setMode"}]}'), {
      hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: "allow" } },
    });
    assert.deepEqual(hookOutput('{"behavior":"deny","message":" no "}')?.hookSpecificOutput.decision, { behavior: "deny", message: "no" });
    for (const bad of ["", "{", "null", '{"behavior":"ask"}', '"allow"']) assert.equal(hookOutput(bad), undefined);
  });
});

describe("decision hook script", () => {
  test("returns the human's answer and cleans up", async () => {
    const denied = await runHook(tempHome(), request(), "5000", '{"behavior":"deny","message":"not now"}');
    assert.equal(JSON.parse(denied.stdout).hookSpecificOutput.decision.message, "not now");
    const home = tempHome();
    const result = await runHook(home, request(), "5000", '{"behavior":"allow"}');
    assert.equal(result.code, 0);
    assert.deepEqual(JSON.parse(result.stdout), { hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: "allow" } } });
    assert.deepEqual(readdirSync(path.join(home, "decisions", "pending")), []);
    assert.deepEqual(readdirSync(path.join(home, "decisions", "answers")), []);
  });

  test("fails open: no answer, a bad answer or another event print nothing", async () => {
    assert.deepEqual(await runHook(tempHome(), request(), "300"), { code: 0, stdout: "" });
    assert.deepEqual(await runHook(tempHome(), request(), "5000", '{"behavior":"maybe"}'), { code: 0, stdout: "" });
    const home = tempHome();
    const other = spawnSync(process.execPath, [HOOK], { input: request({ hook_event_name: "PreToolUse" }), env: { ...process.env, ZENARCH_HOME: home }, encoding: "utf8" });
    assert.equal(other.status, 0);
    assert.equal(other.stdout, "");
    assert.equal(existsSync(path.join(home, "decisions")), false);
  });
});
