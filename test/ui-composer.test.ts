import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { CHAT_MAX, openFolder, parseConversation } from "../ui/src/lib/chat.ts";
import { MAX_DRAFTS, boxAfterSend, canSend, draftKey, getDraft, isWaiting, keyAction, projectName, resetDrafts, setDraft, textDir } from "../ui/src/lib/composer.ts";

const fake = (): Storage & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) } as unknown as Storage & { data: Map<string, string> };
};
beforeEach(() => resetDrafts());

test("drafts are kept per target, saved to storage, capped at 20 and CHAT_MAX", () => {
  const s = fake();
  assert.equal(draftKey("local"), "local");
  assert.equal(draftKey({ session: "a" }), "s:a");
  setDraft("local", "one", s);
  setDraft("s:a", "two", s);
  assert.equal(getDraft("local", s), "one");
  assert.equal(getDraft("s:a", s), "two");
  resetDrafts();
  assert.equal(getDraft("s:a", s), "two", "read back from storage");
  setDraft("s:a", "", s);
  assert.equal(getDraft("s:a", s), "");
  for (let i = 0; i < 25; i++) setDraft(`k${i}`, "x", s);
  assert.equal(Object.keys(JSON.parse(s.data.get("zenarch.drafts") ?? "{}")).length, MAX_DRAFTS);
  setDraft("big", "y".repeat(CHAT_MAX + 50), s);
  assert.equal(getDraft("big", s).length, CHAT_MAX);
  resetDrafts();
  s.data.set("zenarch.drafts", "{broken");
  assert.equal(getDraft("local", s), "", "a broken store is ignored");
  assert.equal(getDraft("x", undefined), "");
});

test("textDir follows the first strong character", () => {
  assert.equal(textDir("مرحبا hello"), "rtl");
  assert.equal(textDir("  12 hello مرحبا"), "ltr");
  assert.equal(textDir("שלום"), "rtl");
  assert.equal(textDir("123 ..."), "auto");
  assert.equal(textDir(""), "auto");
});

test("canSend needs text, room, not busy and a capable target", () => {
  const ok = { text: " hi ", busy: false, capable: true };
  assert.equal(canSend(ok), true);
  assert.equal(canSend({ ...ok, text: "  \n" }), false);
  assert.equal(canSend({ ...ok, text: "x".repeat(CHAT_MAX + 1) }), false);
  assert.equal(canSend({ ...ok, text: "x".repeat(CHAT_MAX) }), true);
  assert.equal(canSend({ ...ok, busy: true }), false);
  assert.equal(canSend({ ...ok, capable: false }), false);
});

test("isWaiting: newest in without a later out, under 10 minutes", () => {
  const now = Date.parse("2026-12-13T10:05:00Z");
  const m = (dir: "in" | "out", at: string) => ({ dir, at });
  assert.equal(isWaiting([m("in", "2026-12-13T10:01:00Z")], now), true);
  assert.equal(isWaiting([m("in", "2026-12-13T10:01:00Z"), m("out", "2026-12-13T10:02:00Z")], now), false);
  assert.equal(isWaiting([m("out", "2026-12-13T10:00:00Z"), m("in", "2026-12-13T10:01:00Z")], now), true);
  assert.equal(isWaiting([m("in", "2026-12-13T09:50:00Z")], now), false);
  assert.equal(isWaiting([], now), false);
});

test("keyAction: Enter sends, Shift+Enter is a new line, Ctrl/Cmd+Enter sends, IME never sends", () => {
  const e = { key: "Enter", shiftKey: false, isComposing: false, ctrlKey: false, metaKey: false };
  assert.equal(keyAction(e), "send");
  assert.equal(keyAction({ ...e, shiftKey: true }), "newline");
  assert.equal(keyAction({ ...e, ctrlKey: true }), "send");
  assert.equal(keyAction({ ...e, metaKey: true, shiftKey: true }), "send");
  assert.equal(keyAction({ ...e, isComposing: true }), "none");
  assert.equal(keyAction({ ...e, key: "a" }), "none");
});

test("the conversation carries the session folder; open-folder posts JSON and reports a refusal", async () => {
  const body = (cwd: unknown) => JSON.stringify({ live: true, cwd, messages: [] });
  assert.equal(parseConversation(body("D:\\work"))?.cwd, "D:\\work");
  assert.equal(parseConversation(body(null))?.cwd, null);
  assert.equal(parseConversation(body(5))?.cwd, null);
  let seen: { url: string; init?: RequestInit } | undefined;
  const ok = (async (url: string, init?: RequestInit) => { seen = { url, ...(init ? { init } : {}) }; return new Response('{"ok":true}', { status: 200 }); }) as unknown as typeof fetch;
  assert.deepEqual(await openFolder("s1", ok), { ok: true });
  assert.equal(seen?.url, "/api/chat/open-folder");
  assert.deepEqual(JSON.parse(String(seen?.init?.body)), { session: "s1" });
  const no = (async () => new Response("no known folder", { status: 404 })) as unknown as typeof fetch;
  assert.deepEqual(await openFolder("s1", no), { ok: false, why: "no known folder" });
  const down = (async () => { throw new Error("x"); }) as unknown as typeof fetch;
  assert.deepEqual(await openFolder("s1", down), { ok: false });
});

test("projectName: the last folder of a Windows or POSIX path", () => {
  assert.equal(projectName("D:\\REZGUI_FOUNDATION\\ZenArch"), "ZenArch");
  assert.equal(projectName("/home/me/work/app/"), "app");
  assert.equal(projectName(null), null);
  assert.equal(projectName("/"), null);
});

test("boxAfterSend: the box stays empty after a send; a failure puts the text back unless something new was typed", () => {
  assert.equal(boxAfterSend("", "hello", true), "");
  assert.equal(boxAfterSend("", "hello", false), "hello");
  assert.equal(boxAfterSend("new words", "hello", false), "new words");
  assert.equal(boxAfterSend("new words", "hello", true), "new words");
});
