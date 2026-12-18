import assert from "node:assert/strict";
import { test } from "node:test";
import { claudeChatOf, claudeChatDot, CLAUDE_CHAT_WORD } from "../ui/src/lib/claude-chat.ts";
import { fallbackOffered, readAlways, saveAlways } from "../ui/src/lib/claude-fallback.ts";
import { chooseTile, leadOf, localTiles } from "../ui/src/lib/connect-screen.ts";
import { translate } from "../ui/src/lib/i18n.ts";
import type { Key } from "../ui/src/lib/i18n.ts";
import { whyOf } from "../ui/src/lib/wait-why.ts";

test("the Claude chat state comes from the proven state of the sessions", () => {
  assert.equal(claudeChatOf({}), "none");
  assert.equal(claudeChatOf({ a: "ready" }), "ready");
  assert.equal(claudeChatOf({ a: "busy", b: "no-answer" }), "ready");
  assert.equal(claudeChatOf({ a: "starting" }), "checking");
  assert.equal(claudeChatOf({ a: "checking", b: "no-answer" }), "no-answer");
  assert.equal(claudeChatOf({ a: "no-answer" }), "no-answer");
  assert.equal(claudeChatDot("ready"), "ready");
  assert.equal(claudeChatDot("no-answer"), "bad");
  assert.equal(claudeChatDot("none"), "key");
});

test("the lead line says Claude is not answering only when it is not", () => {
  assert.equal(leadOf([], "claude", false, "no-answer").key, "cs.lead.claude.no");
  assert.equal(leadOf([], "claude", false, "ready").key, "cs.lead.claude");
  assert.equal(leadOf([], "claude", false).key, "cs.lead.claude");
});

test("the offer to use the local model shows only when Claude does not answer and a local model is up", () => {
  const base = { target: "claude", chat: "no-answer", localEnabled: true, localDown: false } as const;
  assert.equal(fallbackOffered(base), true);
  assert.equal(fallbackOffered({ ...base, chat: "ready" }), false);
  assert.equal(fallbackOffered({ ...base, chat: "none" }), false);
  assert.equal(fallbackOffered({ ...base, localEnabled: false }), false);
  assert.equal(fallbackOffered({ ...base, localDown: true }), false);
  assert.equal(fallbackOffered({ ...base, target: "local" }), false);
});

test("the saved always is kept and removed", () => {
  const m = new Map<string, string>();
  const s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  assert.equal(readAlways(s), false);
  saveAlways(true, s);
  assert.equal(readAlways(s), true);
  saveAlways(false, s);
  assert.equal(readAlways(s), false);
});

test("no terminal words in the normal sentences (English), and both languages have them", () => {
  const keys: Key[] = [...Object.values(CLAUDE_CHAT_WORD), "cs.claude.unavail", "cs.claude.unavail.go", "cs.lead.claude.no", "cs.offer.ask", "cs.offer.yes", "launch.open", "launch.opening", "launch.waiting", "launch.timeout", "wait.why.checking", "wait.why.noAnswer"];
  for (const k of keys) {
    const en = translate("en", k, { name: "X" });
    assert.ok(!/terminal|flag|warning|channel/i.test(en), `${k}: ${en}`);
    assert.notEqual(translate("ar", k, { name: "X" }), en, k);
  }
  assert.deepEqual(whyOf("no-answer"), { key: "wait.why.noAnswer", newChat: false, connect: true });
});

test("after Start it the started gateway stays chosen, even when Claude is connected", () => {
  const rows = [{ kind: "freellmapi", port: 31415, endpoint: "http://127.0.0.1:31415", name: "FreeLLMAPI", state: "needs-key" as const, confirmed: false }];
  const tiles = localTiles(rows);
  assert.equal(chooseTile(tiles, "connected"), "claude", "by itself Claude wins");
  assert.equal(chooseTile(tiles, "connected", "freellmapi"), "freellmapi");
  assert.equal(chooseTile(tiles, "connected", "ollama"), "claude", "a tile that is still off is not kept");
});
