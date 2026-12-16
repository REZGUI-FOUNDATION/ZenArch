import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";

import { answerMac, macMatches, newKey, readKey } from "../src/sensors/answer-mac.mjs";
import { hookOutput, pendingRequest, verifiedOutput, waitMs } from "../src/sensors/decide.mjs";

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

type Answer = { behavior: string; message?: string; mac?: string };
/** An answer signed as the server signs it (P2-119), with the key in `home`. */
const signed = (a: Answer) => (home: string, id: string) => JSON.stringify({ ...a, mac: answerMac(readKey(home) ?? newKey(home), id, a.behavior, a.message) });

/** Run the hook; when `answer` is given, write it as soon as the pending file appears. */
function runHook(home: string, input: string, waitMsText: string, answer?: string | ((home: string, id: string) => string)): Promise<{ code: number | null; stdout: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [HOOK], { env: { ...process.env, ZENARCH_HOME: home, ZENARCH_DECIDE_WAIT_MS: waitMsText } });
    let stdout = "";
    child.stdout.on("data", (d) => (stdout += d));
    const timer = setInterval(() => {
      const dir = path.join(home, "decisions", "pending");
      const file = existsSync(dir) ? readdirSync(dir).find((f) => f.endsWith(".json")) : undefined;
      if (answer === undefined || file === undefined) return;
      writeFileSync(path.join(home, "decisions", "answers", file), typeof answer === "string" ? answer : answer(home, file.slice(0, -5)));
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
    assert.equal(waitMs({}), 120_000);
    assert.equal(waitMs({ ZENARCH_DECIDE_WAIT_MS: "0" }), 0);
    assert.equal(waitMs({ ZENARCH_DECIDE_WAIT_MS: "999999" }), 120_000);
    assert.equal(waitMs({ ZENARCH_DECIDE_WAIT_MS: "-5" }), 120_000);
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
    const denied = await runHook(tempHome(), request(), "5000", signed({ behavior: "deny", message: "not now" }));
    assert.equal(JSON.parse(denied.stdout).hookSpecificOutput.decision.message, "not now");
    const home = tempHome();
    const result = await runHook(home, request(), "5000", signed({ behavior: "allow" }));
    assert.equal(result.code, 0);
    assert.deepEqual(JSON.parse(result.stdout), { hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: "allow" } } });
    assert.deepEqual(readdirSync(path.join(home, "decisions", "pending")), []);
    assert.deepEqual(readdirSync(path.join(home, "decisions", "answers")), []);
  });

  test("fails open: no answer, a bad answer or another event print nothing", async () => {
    assert.deepEqual(await runHook(tempHome(), request(), "300"), { code: 0, stdout: "" });
    assert.deepEqual(await runHook(tempHome(), request(), "5000", signed({ behavior: "maybe" })), { code: 0, stdout: "" });
    const home = tempHome();
    const other = spawnSync(process.execPath, [HOOK], { input: request({ hook_event_name: "PreToolUse" }), env: { ...process.env, ZENARCH_HOME: home }, encoding: "utf8" });
    assert.equal(other.status, 0);
    assert.equal(other.stdout, "");
    assert.equal(existsSync(path.join(home, "decisions")), false);
  });

  test("an answer without the server's mac is refused and logged, never obeyed (P2-119, #331)", async () => {
    const forged = [
      '{"behavior":"allow"}',
      (h: string, id: string) => JSON.stringify({ behavior: "allow", mac: answerMac("ab".repeat(32), id, "allow") }),
      (h: string, id: string) => JSON.stringify({ behavior: "allow", mac: JSON.parse(signed({ behavior: "deny" })(h, id)).mac }),
    ];
    for (const answer of forged) {
      const home = tempHome();
      newKey(home);
      assert.deepEqual(await runHook(home, request(), "5000", answer), { code: 0, stdout: "" });
      const events = path.join(home, "events");
      const line = JSON.parse(readFileSync(path.join(events, readdirSync(events)[0]!), "utf8").trim());
      assert.equal(line.type, "decision.refused");
      assert.equal(line.data.reason, "bad-mac");
      assert.deepEqual(Object.keys(line.data).sort(), ["reason", "request"]);
    }
  });
});

describe("answer proof", () => {
  test("verifiedOutput needs a key and a matching mac over id, behavior and message", () => {
    const key = "cd".repeat(32);
    const id = "11111111-1111-4111-8111-111111111111";
    const deny = JSON.stringify({ behavior: "deny", message: "no", mac: answerMac(key, id, "deny", "no") });
    assert.equal(verifiedOutput(deny, id, key).output?.hookSpecificOutput.decision.behavior, "deny");
    assert.equal(verifiedOutput(deny, id, undefined).reason, "no-key");
    assert.equal(verifiedOutput(deny, "22222222-2222-4222-8222-222222222222", key).reason, "bad-mac");
    assert.equal(verifiedOutput(deny.replace('"no"', '"yes"'), id, key).reason, "bad-mac");
    assert.equal(verifiedOutput("{", id, key).reason, "malformed");
    assert.equal(macMatches(key, id, "allow", undefined, "short"), false);
    assert.equal(macMatches("bad", id, "allow", undefined, answerMac(key, id, "allow")), false);
  });

  test("newKey writes a fresh key each time; readKey ignores a malformed file", () => {
    const home = tempHome();
    assert.equal(readKey(home), undefined);
    const a = newKey(home);
    assert.equal(readKey(home), a);
    assert.notEqual(newKey(home), a);
    writeFileSync(path.join(home, "decisions", "answer.key"), "not a key\n");
    assert.equal(readKey(home), undefined);
  });
});
