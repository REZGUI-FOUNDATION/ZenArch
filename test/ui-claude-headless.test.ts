import assert from "node:assert/strict";
import { test } from "node:test";
import { FAIL_PROBLEM } from "../src/core/claude-headless.ts";
import { problemOf } from "../src/core/problems.ts";
import { checkHeadless, parseCheck, parseState } from "../ui/src/lib/claude-headless.ts";
import { chooseTile, claudeDot, claudeOf } from "../ui/src/lib/connect-screen.ts";
import { CHAT_PROBLEM, wordsOf } from "../ui/src/lib/error-words.ts";

test("the Claude tile: an installed Claude Code is headless; green only once its check answered", () => {
  const plan = { state: "plan" };
  assert.equal(claudeOf(plan, { installed: true, check: { ok: true } }), "headless");
  assert.equal(claudeOf(plan, { installed: true, check: null }), "check");
  assert.equal(claudeOf(plan, { installed: true, check: { ok: false, code: "claude-signin" } }), "signin");
  assert.equal(claudeOf(plan, { installed: false, check: null }), "plan", "not installed: the channel flow as before");
  assert.deepEqual(["headless", "check", "signin"].map((s) => claudeDot(s as "headless")), ["ready", "key", "bad"]);
  assert.equal(chooseTile([], "check"), "claude");
});

test("the state and check answers are read field by field; a failed call is a claude-failed answer", async () => {
  assert.deepEqual(parseState({ installed: true, check: { ok: true, at: "t" } }), { installed: true, check: { ok: true, at: "t" } });
  assert.equal(parseState({}), undefined);
  assert.deepEqual(parseCheck({ ok: false, code: "claude-signin", error: "Not logged in" }), { ok: false, code: "claude-signin", error: "Not logged in" });
  const down = (async () => new Response("", { status: 500 })) as unknown as typeof fetch;
  assert.equal((await checkHeadless("en", down)).ok, false);
});

test("each failure of headless Claude has its words, its one button and the same problem code as the server", () => {
  for (const [kind, code] of Object.entries(FAIL_PROBLEM)) {
    assert.equal(CHAT_PROBLEM[kind as keyof typeof CHAT_PROBLEM], code, kind);
    assert.ok(problemOf(code) !== undefined, code);
    assert.notEqual(wordsOf(kind).sentence, "cs.err.error", kind);
  }
});
