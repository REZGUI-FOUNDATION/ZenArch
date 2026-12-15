import assert from "node:assert/strict";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { AuditLog } from "../src/core/audit.ts";
import { writeAnswer } from "../src/core/decisions.ts";
import { auditView } from "../src/server/audit-route.ts";
import { decisionsRoute } from "../src/server/decisions-route.ts";
import { startServer } from "../src/server/http.ts";
import { readKey } from "../src/sensors/answer-mac.mjs";
import { hookOutput, pendingRequest, verifiedOutput } from "../src/sensors/decide.mjs";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const T0 = new Date("2026-12-15T03:00:00Z");
const hook = JSON.stringify({ hook_event_name: "PermissionRequest", session_id: "s1", tool_name: "Bash", tool_input: { command: "rm -r build" } });

function withHome(fn: (home: string, answer: (id: string) => string) => Promise<void> | void): Promise<void> {
  const home = mkdtempSync(path.join(tmpdir(), "zen-answer-"));
  mkdirSync(path.join(home, "decisions", "pending"), { recursive: true });
  writeFileSync(path.join(home, "decisions", "pending", `${A}.json`), JSON.stringify(pendingRequest(hook, A, T0, 25_000)));
  const answer = (id: string) => readFileSync(path.join(home, "decisions", "answers", `${id}.json`), "utf8");
  return Promise.resolve(fn(home, answer)).finally(() => rmSync(home, { recursive: true, force: true }));
}

test("allow: the hook turns the answer file into its allow decision; a second answer is refused", () =>
  withHome((home, answer) => {
    assert.equal(writeAnswer(home, A, "allow", "ignored on allow", T0), "ok");
    assert.deepEqual(hookOutput(answer(A)), { hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: "allow" } } });
    assert.equal(writeAnswer(home, A, "deny", undefined, T0), "answered");
    assert.deepEqual(readdirSync(path.join(home, "decisions", "answers")), [`${A}.json`]); // no temp file left
  }));

test("the server signs each answer with the key of the data home; the hook verifies it (P2-119)", () =>
  withHome((home, answer) => {
    assert.equal(writeAnswer(home, A, "deny", "  not now ", T0), "ok");
    const result = verifiedOutput(answer(A), A, readKey(home));
    assert.deepEqual(result.output?.hookSpecificOutput.decision, { behavior: "deny", message: "not now" });
    assert.equal(verifiedOutput(answer(A), B, readKey(home)).reason, "bad-mac");
  }));

test("deny carries the trimmed message; unknown, bad and expired ids write nothing", () =>
  withHome((home, answer) => {
    assert.equal(writeAnswer(home, B, "allow", undefined, T0), "unknown");
    assert.equal(writeAnswer(home, "../x", "allow", undefined, T0), "unknown");
    assert.equal(writeAnswer(home, A, "deny", undefined, new Date(T0.getTime() + 25_000)), "expired");
    assert.equal(existsSync(path.join(home, "decisions", "answers", `${A}.json`)), false);
    assert.equal(writeAnswer(home, A, "deny", "  use the build script  ", T0), "ok");
    assert.deepEqual(hookOutput(answer(A))?.hookSpecificOutput.decision, { behavior: "deny", message: "use the build script" });
  }));

test("POST /api/decisions/answer: write checks, validation, then the answer", () =>
  withHome(async (home, answer) => {
    const s = await startServer({ home, port: 0, token: "tok", routes: [decisionsRoute(home, () => T0)] });
    const origin = `http://127.0.0.1:${s.port}`;
    const post = (body: string, headers: Record<string, string> = {}) =>
      new Promise<number>((resolve, reject) => {
        const h = { "x-zenarch-token": "tok", origin, "sec-fetch-site": "same-origin", "content-type": "application/json", ...headers };
        const req = request({ host: "127.0.0.1", port: s.port, method: "POST", path: "/api/decisions/answer", headers: h }, (res) => {
          res.resume();
          res.on("end", () => resolve(res.statusCode ?? 0));
        });
        req.on("error", reject);
        req.end(body);
      });
    try {
      assert.equal(await post(JSON.stringify({ id: A, behavior: "allow" }), { origin: "http://evil.example" }), 403);
      assert.equal(await post(JSON.stringify({ id: A, behavior: "maybe" })), 400);
      assert.equal(await post(JSON.stringify({ id: A, behavior: "deny", message: "x".repeat(501) })), 400);
      assert.equal(await post(JSON.stringify({ id: B, behavior: "allow" })), 404);
      assert.equal(await post(JSON.stringify({ id: A, behavior: "deny", message: "no" })), 200);
      assert.equal(JSON.parse(answer(A)).behavior, "deny");
      assert.equal(await post(JSON.stringify({ id: A, behavior: "allow" })), 409);
    } finally {
      await s.close();
    }
  }));

test("every answer is audited with its source before the file is written; no audit, no answer", () =>
  withHome(async (home) => {
    const s = await startServer({ home, port: 0, token: "tok", routes: [decisionsRoute(home, () => T0)] });
    const origin = `http://127.0.0.1:${s.port}`;
    const post = (body: unknown) =>
      new Promise<number>((resolve, reject) => {
        const h = { "x-zenarch-token": "tok", origin, "sec-fetch-site": "same-origin", "content-type": "application/json" };
        const req = request({ host: "127.0.0.1", port: s.port, method: "POST", path: "/api/decisions/answer", headers: h }, (res) => {
          res.resume();
          res.on("end", () => resolve(res.statusCode ?? 0));
        });
        req.on("error", reject);
        req.end(JSON.stringify(body));
      });
    try {
      assert.equal(await post({ id: A, behavior: "deny", message: "not now" }), 200);
      assert.equal(await post({ id: A, behavior: "allow" }), 409); // refused answers are not audited
      const log = new AuditLog(home);
      assert.deepEqual(log.verify(), { ok: true, count: 1 });
      const [entry] = auditView(home).entries;
      assert.deepEqual([entry?.actor, entry?.action, entry?.target, entry?.detail], ["board", "decision.answer", A, { behavior: "deny", source: "cockpit", tool: "Bash", message: true, session: "s1" }]);
      assert.equal(JSON.stringify(entry).includes("not now"), false); // the message text stays out of the log
      // A broken audit tail: the route refuses and writes no answer.
      writeFileSync(path.join(home, "decisions", "pending", `${B}.json`), JSON.stringify(pendingRequest(hook, B, T0, 25_000)));
      const day = readdirSync(path.join(home, "audit"))[0]!;
      appendFileSync(path.join(home, "audit", day), "not json\n");
      assert.equal(await post({ id: B, behavior: "allow" }), 500);
      assert.equal(existsSync(path.join(home, "decisions", "answers", `${B}.json`)), false);
    } finally {
      await s.close();
    }
  }));
