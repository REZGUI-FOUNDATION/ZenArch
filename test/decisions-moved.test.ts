// P2-011: the card goes when nobody waits for it any more, and a late answer does nothing and says so.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { listPending } from "../src/core/decisions.ts";
import type { PendingDecision } from "../src/core/decisions.ts";
import { endMovedOn, endsRequest } from "../src/core/decisions-moved.ts";
import { decisionsRoute } from "../src/server/decisions-route.ts";
import { startServer } from "../src/server/http.ts";
import { createStream } from "../src/server/sse.ts";
import { buildEvent, record } from "../src/sensors/observe.mjs";

const A = "11111111-1111-4111-8111-111111111111";
const HOOK = path.resolve("src/sensors/decide.mjs");
const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
function tempHome(): string {
  const home = mkdtempSync(path.join(tmpdir(), "zen-moved-"));
  dirs.push(home);
  mkdirSync(path.join(home, "decisions", "pending"), { recursive: true });
  return home;
}
const call = { session_id: "s1", tool_name: "Bash", tool_input: { command: "npm run build" } };
const ask = (over: object = {}): PendingDecision => ({ id: A, ts: "2026-12-16T10:00:00.000Z", expires: "2026-12-16T10:02:00.000Z", ...call, ...over });
const event = (type: string, data: object, ts = "2026-12-16T10:00:05.000Z") => ({ type: `hook.${type}`, ts, data });
const observe = (home: string, name: string, data: object, at: Date) => record(home, buildEvent(JSON.stringify({ hook_event_name: name, ...data }), false), at);

test("what ends a request: the same call, the end of the turn, a new prompt, the end of the session", () => {
  for (const type of ["post-tool-use", "post-tool-use-failure", "permission-denied"]) assert.equal(endsRequest(event(type, call), ask()), true, type);
  for (const type of ["stop", "stop-failure", "user-prompt-submit", "session-end"]) assert.equal(endsRequest(event(type, { session_id: "s1" }), ask()), true, type);
});

test("what does not: another session, an older event, another call of the same turn, a notification", () => {
  assert.equal(endsRequest(event("post-tool-use", { ...call, session_id: "s2" }), ask()), false);
  assert.equal(endsRequest(event("post-tool-use", call, "2026-12-16T09:59:59.000Z"), ask()), false);
  assert.equal(endsRequest(event("post-tool-use", { ...call, tool_input: { command: "ls" } }), ask()), false, "a parallel call that needed no permission");
  assert.equal(endsRequest(event("post-tool-use", { ...call, tool_name: "Read" }), ask()), false);
  assert.equal(endsRequest(event("notification", { session_id: "s1" }), ask()), false);
  for (const bad of [{}, { type: "hook.stop", ts: "x", data: call }, { type: "hook.stop", ts: "2026-12-16T10:00:05.000Z", data: null }]) assert.equal(endsRequest(bad, ask()), false);
});

test("a subagent's request outlives the turn of the main agent and ends with the subagent", () => {
  const d = ask({ agent_id: "a1" });
  assert.equal(endsRequest(event("stop", { session_id: "s1" }), d), false);
  assert.equal(endsRequest(event("subagent-stop", { session_id: "s1", agent_id: "a2" }), d), false);
  assert.equal(endsRequest(event("subagent-stop", { session_id: "s1", agent_id: "a1" }), d), true);
});

test("endMovedOn removes only what is over: by the observer's own events, or because the hook is gone", () => {
  const home = tempHome();
  const file = path.join(home, "decisions", "pending", `${A}.json`);
  const now = new Date("2026-12-16T10:00:10.000Z");
  const put = (over: object = {}) => writeFileSync(file, JSON.stringify({ v: 1, ...ask(over) }));
  put();
  observe(home, "PostToolUse", { ...call, tool_input: { command: "ls" } }, new Date("2026-12-16T10:00:02.000Z"));
  assert.equal(endMovedOn(home, now), 0);
  put({ pid: 4242 });
  assert.equal(endMovedOn(home, now, () => true), 0);
  assert.equal(endMovedOn(home, now, () => false), 1, "the process is gone");
  put();
  appendFileSync(path.join(home, "events", "2026-12-16.jsonl"), '{"torn s1\n');
  observe(home, "PostToolUse", call, new Date("2026-12-16T10:00:03.000Z"));
  assert.equal(endMovedOn(home, now), 1);
  assert.equal(existsSync(file), false);
  assert.equal(endMovedOn(home, now), 0);
});

test("live: the human answers in the session first; the card goes, the hook prints nothing, a late Allow is refused in plain words", async () => {
  const home = tempHome();
  const stream = createStream(home, { pollMs: 100 });
  const s = await startServer({ home, port: 0, token: "tok", routes: [stream.route, decisionsRoute(home)] });
  try {
    const child = spawn(process.execPath, [HOOK], { env: { ...process.env, ZENARCH_HOME: home, ZENARCH_DECIDE_WAIT_MS: "60000" } });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    const ended = new Promise<number | null>((resolve) => child.on("close", resolve));
    child.stdin.end(JSON.stringify({ hook_event_name: "PermissionRequest", cwd: "/w", ...call }));
    while (listPending(home).length === 0) await new Promise((r) => setTimeout(r, 20));
    const id = listPending(home)[0]!.id;
    observe(home, "PostToolUse", call, new Date(Date.now() + 1));
    assert.equal(await ended, 0);
    assert.equal(out, "", "it decides nothing");
    const origin = `http://127.0.0.1:${s.port}`;
    const res = await fetch(`${origin}/api/decisions/answer`, { method: "POST", headers: { "x-zenarch-token": "tok", origin, "sec-fetch-site": "same-origin", "content-type": "application/json" }, body: JSON.stringify({ id, behavior: "allow" }) });
    assert.equal(res.status, 404);
    const body = (await res.json()) as { error: string; reason: string };
    assert.equal(body.reason, "unknown");
    assert.match(body.error, /^Nothing was sent/);
    assert.equal(existsSync(path.join(home, "decisions", "answers")) ? readdirSync(path.join(home, "decisions", "answers")).length : 0, 0);
    assert.equal(existsSync(path.join(home, "audit")), false, "a refused answer is no decision");
  } finally {
    stream.close();
    await s.close();
  }
});
