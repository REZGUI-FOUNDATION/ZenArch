import assert from "node:assert/strict";
import { test } from "node:test";
import { applyEvent, getAssistant, getLocalChat, isPhoneDoor, parseLocalLine, parseSettings, parseTest, removeGateway, saveAssistant, saveGateway, sendLocal, splitLines, testConnection, useGateway } from "../ui/src/lib/assistant.ts";
import type { LocalEvent } from "../ui/src/lib/assistant.ts";

const msg = (id: string, dir: "in" | "out", text = "hi <b>x</b>") => ({ id, dir, text, at: "2026-12-13T10:00:00Z" });
const FAKE = ["fake", "local", "SECRET", "value"].join("-");

test("settings and test answers are checked for shape", () => {
  const s = { choice: "local", local: { enabled: true, endpoint: "http://127.0.0.1:1/v1", model: "m", keySet: true, images: false }, gateways: [] };
  assert.deepEqual(parseSettings(s), s);
  assert.deepEqual(parseSettings({ local: { enabled: false, endpoint: "", model: "", keySet: false } })?.choice, undefined);
  assert.equal(parseSettings({ choice: "other", local: s.local }), undefined);
  assert.equal(parseSettings({ local: { enabled: "yes" } }), undefined);
  assert.deepEqual(parseTest({ ok: true, models: ["a", "b"] }), { ok: true, models: ["a", "b"], routes: [] });
  assert.deepEqual(parseTest({ ok: false, error: "HTTP 401" }), { ok: false, error: "HTTP 401" });
  assert.equal(parseTest({ ok: true, models: [1] }), undefined);
});

test("NDJSON lines become events; unknown or broken lines are skipped", () => {
  assert.deepEqual(parseLocalLine(JSON.stringify({ delta: "ab" })), { kind: "delta", text: "ab" });
  assert.equal(parseLocalLine(JSON.stringify({ message: msg("1", "in") }))?.kind, "message");
  assert.equal(parseLocalLine(JSON.stringify({ reply: msg("2", "out") }))?.kind, "reply");
  assert.deepEqual(parseLocalLine('{"error":"boom"}'), { kind: "error", error: "boom" });
  assert.equal(parseLocalLine("not json"), undefined);
  assert.equal(parseLocalLine('{"reply":{"id":1}}'), undefined);
  assert.deepEqual(splitLines('{"a":1}\n{"b"'), { lines: ['{"a":1}'], rest: '{"b"' });
  assert.deepEqual(splitLines("\n\n"), { lines: [], rest: "" });
});

test("events add each message once and keep its text as it is", () => {
  const e = (kind: "message" | "reply", id: string): LocalEvent => ({ kind, message: msg(id, kind === "message" ? "in" : "out") });
  const a = applyEvent([], e("message", "1"));
  assert.equal(applyEvent(a, e("message", "1")).length, 1);
  assert.equal(applyEvent(a, e("reply", "2")).length, 2);
  assert.equal(applyEvent(a, { kind: "delta", text: "x" }), a);
  assert.equal(a[0]?.text, "hi <b>x</b>");
});

test("sendLocal reads a chunked stream, even when a line is cut in the middle", async () => {
  const lines = [JSON.stringify({ message: msg("1", "in") }), JSON.stringify({ delta: "Hel" }), JSON.stringify({ delta: "lo" }), JSON.stringify({ reply: msg("2", "out", "Hello") })].join("\n") + "\n";
  const bytes = new TextEncoder().encode(lines);
  let seen: { url: string; init?: RequestInit } | undefined;
  const f = (async (url: string, init?: RequestInit) => {
    seen = { url, ...(init ? { init } : {}) };
    const body = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(bytes.slice(0, 40)); c.enqueue(bytes.slice(40)); c.close(); } });
    return new Response(body, { status: 200 });
  }) as unknown as typeof fetch;
  const got: LocalEvent[] = [];
  await sendLocal("hello", (e) => got.push(e), f);
  assert.deepEqual(got.map((e) => e.kind), ["message", "delta", "delta", "reply"]);
  assert.equal(seen?.url, "/api/chat/local");
  assert.deepEqual(JSON.parse(String(seen?.init?.body)), { text: "hello" });
});

test("sendLocal reports a refusal, a cut stream and no network as one error", async () => {
  const run = async (f: typeof fetch) => { const got: LocalEvent[] = []; await sendLocal("x", (e) => got.push(e), f); return got; };
  assert.deepEqual(await run((async () => new Response('{"error":"the local model is off"}', { status: 409 })) as unknown as typeof fetch), [{ kind: "error", error: "the local model is off" }]);
  assert.deepEqual(await run((async () => new Response("", { status: 500 })) as unknown as typeof fetch), [{ kind: "error", error: "HTTP 500" }]);
  assert.deepEqual(await run((async () => new Response(JSON.stringify({ delta: "a" }) + "\n", { status: 200 })) as unknown as typeof fetch), [{ kind: "delta", text: "a" }, { kind: "error", error: "the answer ended early", code: "cut-off" }]);
  assert.deepEqual(await run((async () => { throw new Error("x"); }) as unknown as typeof fetch), [{ kind: "error", error: "offline", code: "offline" }]);
});

test("the key goes only in a POST body, never in a URL", async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    calls.push({ url, ...(init ? { init } : {}) });
    return new Response(JSON.stringify(url.endsWith("/test") ? { ok: true, models: ["m"] } : { local: { enabled: true, endpoint: "", model: "", keySet: true } }), { status: 200 });
  }) as unknown as typeof fetch;
  assert.deepEqual(await testConnection({ endpoint: "http://127.0.0.1:1/v1", key: FAKE }, f), { ok: true, models: ["m"], routes: [] });
  const saved = await saveAssistant({ key: FAKE }, f);
  assert.equal(saved.ok, true);
  for (const c of calls) {
    assert.equal(c.init?.method, "POST");
    assert.ok(!c.url.includes(FAKE));
    assert.ok(String(c.init?.body).includes(FAKE));
  }
});

test("a failed settings call gives the server's reason, and the chat read checks its shape", async () => {
  const no = (async () => new Response('{"error":"endpoint must be local"}', { status: 400 })) as unknown as typeof fetch;
  assert.deepEqual(await saveAssistant({ endpoint: "http://example.com/v1" }, no), { ok: false, error: "endpoint must be local" });
  assert.deepEqual(await testConnection({}, (async () => { throw new Error("x"); }) as unknown as typeof fetch), { ok: false, error: "offline" });
  const ok = (async () => new Response(JSON.stringify({ enabled: true, model: "m", messages: [msg("1", "in")] }), { status: 200 })) as unknown as typeof fetch;
  const r = await getLocalChat(ok);
  assert.equal(r.ok && r.value.messages.length, 1);
  const bad = (async () => new Response(JSON.stringify({ enabled: true, model: "m", messages: [{ id: 1 }] }), { status: 200 })) as unknown as typeof fetch;
  assert.equal((await getLocalChat(bad)).ok, false);
});

test("saved gateways: the list is checked row by row, and each call goes to its own route", async () => {
  const g = { id: "g-1", name: "A", endpoint: "http://127.0.0.1:1/v1", images: true, keySet: true };
  const base = { local: { enabled: false, endpoint: "", model: "", keySet: false } };
  assert.deepEqual(parseSettings({ ...base, gateways: [g, { id: 2 }, "x"], active: "g-1" })?.gateways, [g]);
  assert.equal(parseSettings({ ...base, gateways: [g], active: "g-1" })?.active, "g-1");
  const calls: { url: string; body: unknown }[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify({ ...base, gateways: [g] }), { status: 200 });
  }) as unknown as typeof fetch;
  assert.equal((await saveGateway({ name: "A", endpoint: g.endpoint, key: FAKE }, f)).ok, true);
  await removeGateway("g-1", f);
  await useGateway("g-1", "m", f);
  assert.deepEqual(calls.map((c) => c.url), ["/api/assistant/gateways", "/api/assistant/gateways/remove", "/api/assistant/use"]);
  assert.deepEqual(calls.slice(1).map((c) => c.body), [{ id: "g-1" }, { id: "g-1", model: "m" }]);
});

test("the phone's door is known by its answer, also when it says too many requests (P6-121)", async () => {
  const door = async (status: number, body: string) => { const r = await getAssistant((async () => new Response(body, { status })) as typeof fetch); return !r.ok && isPhoneDoor(r.error); };
  assert.equal(await door(404, "Not found.\n"), true);
  assert.equal(await door(429, "Too many requests from this phone: wait a minute.\n"), true);
  assert.equal(await door(500, "Internal error.\n"), false);
});

test("sendLocal sends `again` only when asked, and keeps the server's code of a refusal (claude-busy)", async () => {
  let body: unknown;
  const f = (async (_u: string, init?: RequestInit) => { body = JSON.parse(String(init?.body)); return new Response('{"error":"Claude is still answering","code":"claude-busy"}', { status: 409 }); }) as unknown as typeof fetch;
  const got: LocalEvent[] = [];
  await sendLocal("x", (e) => got.push(e), f, undefined, [], "default", "/api/chat/claude", undefined, true);
  assert.deepEqual(body, { text: "x", again: true });
  assert.deepEqual(got, [{ kind: "error", error: "Claude is still answering", code: "claude-busy" }]);
});
