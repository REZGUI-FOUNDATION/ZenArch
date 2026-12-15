import assert from "node:assert/strict";
import { test } from "node:test";
import { parseConversation, parseLive, sendChat } from "../ui/src/lib/chat.ts";

const m = (id: string, dir: string, at: string) => ({ id, dir, text: "hi\n<b>x</b>", at });

test("the live list is read, a wrong shape is refused", () => {
  assert.deepEqual(parseLive('{"live":["a","b"]}'), ["a", "b"]);
  assert.equal(parseLive('{"live":[1]}'), undefined);
  assert.equal(parseLive("nope"), undefined);
});

test("a conversation is sorted oldest first and keeps its text as it is", () => {
  const c = parseConversation(JSON.stringify({ session: "s", live: true, messages: [m("2", "out", "2026-12-13T10:00:02Z"), m("1", "in", "2026-12-13T10:00:01Z")] }));
  assert.deepEqual(c?.messages.map((x) => x.id), ["1", "2"]);
  assert.equal(c?.messages[0]?.text, "hi\n<b>x</b>");
  assert.equal(parseConversation(JSON.stringify({ live: true, messages: [m("1", "sideways", "x")] })), undefined);
  // P1-036: the folder's git branch, null when missing, empty or not text.
  assert.equal(parseConversation(JSON.stringify({ live: true, branch: "feat/x", messages: [] }))?.branch, "feat/x");
  for (const branch of [undefined, null, "", 3]) assert.equal(parseConversation(JSON.stringify({ live: true, branch, messages: [] }))?.branch, null);
});

test("send posts JSON; 201 gives the message, a refusal gives the plain-text reason", async () => {
  let seen: { url: string; init?: RequestInit } | undefined;
  const ok = (async (url: string, init?: RequestInit) => { seen = { url, ...(init ? { init } : {}) }; return new Response(JSON.stringify({ message: m("9", "in", "2026-12-13T10:00:00Z") }), { status: 201 }); }) as unknown as typeof fetch;
  const r = await sendChat("s1", "hello", [], ok);
  assert.equal(r.ok, true);
  assert.equal(seen?.url, "/api/chat");
  assert.equal(seen?.init?.method, "POST");
  assert.deepEqual(JSON.parse(String(seen?.init?.body)), { session: "s1", text: "hello" });
  const no = (async () => new Response("no live channel", { status: 409 })) as unknown as typeof fetch;
  assert.deepEqual(await sendChat("s1", "x", [], no), { ok: false, why: "no live channel" });
  const down = (async () => { throw new Error("x"); }) as unknown as typeof fetch;
  assert.deepEqual(await sendChat("s1", "x", [], down), { ok: false });
});
