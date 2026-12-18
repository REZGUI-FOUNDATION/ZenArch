import assert from "node:assert/strict";
import { test } from "node:test";
import { canAnswer, parseReady, parseStates } from "../ui/src/lib/chat.ts";
import { pillOf } from "../ui/src/lib/connect-pill.ts";
import { whyOf } from "../ui/src/lib/wait-why.ts";

const body = (live: string[], states?: Record<string, string>): string => JSON.stringify({ live, ...(states === undefined ? {} : { states }) });

test("only a session that proved a round trip counts as ready (C, F)", () => {
  assert.deepEqual(parseReady(body(["a", "b", "c"], { a: "ready", b: "checking", c: "busy" })), ["a", "c"]);
  assert.deepEqual(parseReady(body(["a"], { a: "no-answer" })), []);
  assert.deepEqual(parseReady(body(["a"])), ["a"]); // an old server sends no states
  assert.deepEqual(parseStates(body(["a"], { a: "ready" })), { a: "ready" });
  assert.equal(canAnswer("busy"), true);
  assert.equal(canAnswer("starting"), false);
});

test("the Claude pill is green only when a chat answers (C)", () => {
  const base = { assistant: "claude-channels" as const, enabled: false, name: "" };
  assert.deepEqual(pillOf({ ...base, claudeReady: true }), { key: "cs.pill.on", name: "Claude", dot: "ready" });
  assert.deepEqual(pillOf({ ...base, claudeReady: false }), { key: "cs.pill.wait", name: "Claude", dot: "key" });
});

test("a late reply says the real reason, with a new-chat button only where a new chat helps (G)", () => {
  assert.deepEqual(whyOf("no-answer"), { key: "wait.why.noAnswer", newChat: false, connect: true });
  assert.deepEqual(whyOf("checking"), { key: "wait.why.checking", newChat: false });
  assert.deepEqual(whyOf("busy"), { key: "wait.why.busy", newChat: false });
  assert.deepEqual(whyOf(undefined), { key: "wait.why.off", newChat: true });
});
