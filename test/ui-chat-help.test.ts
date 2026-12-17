import assert from "node:assert/strict";
import { test } from "node:test";
import { ACTIONS } from "../src/server/assistant-toolset.ts";
import { ACTION_IDS, actionOf } from "../ui/src/lib/action-map.ts";
import { applyEvent, parseLocalLine, parseTest, sendLocal } from "../ui/src/lib/assistant.ts";
import type { LocalEvent } from "../ui/src/lib/assistant.ts";
import { dockState } from "../ui/src/lib/chat-size.ts";
import { pillOf } from "../ui/src/lib/connect-pill.ts";
import { wordsOf } from "../ui/src/lib/error-words.ts";
import { offerNow, parseWatchView, watchDot } from "../ui/src/lib/gateway-view.ts";
import { translate } from "../ui/src/lib/i18n.ts";
import type { Key } from "../ui/src/lib/i18n.ts";
import { parseMore } from "../ui/src/lib/footer-more.ts";
import { findModels, menuOf, modelLabel, routeItem } from "../ui/src/lib/model-menu.ts";
import { waitBack } from "../ui/src/lib/restart.ts";

const en = (key: Key, vars?: Record<string, string | number>): string => translate("en", key, vars);
const ar = (key: Key, vars?: Record<string, string | number>): string => translate("ar", key, vars);

test("every action id of the server has a button, and an unknown id draws nothing", () => {
  const server = [...ACTIONS]; // the closed list the server accepts: a new id there needs a button here
  assert.deepEqual([...ACTION_IDS].sort(), [...server].sort());
  for (const id of server) {
    const a = actionOf(id);
    assert.ok(a, id);
    assert.ok(en(a.label) !== a.label && ar(a.label) !== a.label, id);
  }
  assert.equal(actionOf("delete-everything"), undefined);
  assert.equal(actionOf(""), undefined);
});

test("restart and repair ask once and post a confirmed write; the others only go to a page", () => {
  const post = (id: string) => actionOf(id)?.to;
  assert.equal(post("restart")?.kind, "post");
  assert.equal((post("restart") as { path: string }).path, "/api/restart");
  assert.equal((post("repair") as { path: string }).path, "/api/policy/repair/run");
  for (const id of ["open-health", "open-settings", "open-tasks", "open-decisions", "open-sessions", "run-check"]) assert.equal(post(id)?.kind, "page", id);
  assert.equal(post("connect-claude")?.kind, "connect");
});

test("the stream lines of the local chat: an action, and an error with its code", () => {
  assert.deepEqual(parseLocalLine(`{"action":"open-health"}`), { kind: "action", id: "open-health" });
  assert.deepEqual(parseLocalLine(`{"error":"HTTP 401","code":"key-refused"}`), { kind: "error", error: "HTTP 401", code: "key-refused" });
  assert.deepEqual(parseLocalLine(`{"error":"old server"}`), { kind: "error", error: "old server" });
  const all = applyEvent([], { kind: "action", id: "restart" });
  assert.deepEqual(all, [], "an action is not a message");
});

const streamOf = (lines: string[], hold: boolean, signal?: AbortSignal): Response => {
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const l of lines) c.enqueue(enc.encode(`${l}\n`));
      if (!hold) c.close();
      else signal?.addEventListener("abort", () => c.error(new DOMException("aborted", "AbortError")));
    },
  });
  return new Response(body, { status: 200 });
};

test("Stop ends the stream with the code `stopped`, and the text so far was already given", async () => {
  const seen: LocalEvent[] = [];
  const stop = new AbortController();
  const fake: typeof fetch = (_url, init) => Promise.resolve(streamOf([`{"delta":"Hel"}`, `{"delta":"lo"}`], true, init?.signal ?? undefined));
  const done = sendLocal("hi", (e) => { seen.push(e); if (e.kind === "delta" && e.text === "lo") stop.abort(); }, fake, stop.signal);
  await done;
  assert.deepEqual(seen.map((e) => e.kind), ["delta", "delta", "error"]);
  assert.deepEqual(seen.at(-1), { kind: "error", error: "stopped", code: "stopped" });
  assert.equal(wordsOf("stopped").fix, "none");
});

test("a stream that ends without a reply is a cut-off, and a lost connection is offline", async () => {
  const seen: LocalEvent[] = [];
  await sendLocal("hi", (e) => seen.push(e), () => Promise.resolve(streamOf([`{"delta":"x"}`], false)));
  assert.deepEqual(seen.at(-1), { kind: "error", error: "the answer ended early", code: "cut-off" });
  const off: LocalEvent[] = [];
  await sendLocal("hi", (e) => off.push(e), () => Promise.reject(new TypeError("fetch failed")));
  assert.deepEqual(off, [{ kind: "error", error: "offline", code: "offline" }]);
});

test("the gateway watch is read as the live event and the answer of GET /api/assistant carry it", () => {
  assert.deepEqual(parseWatchView({ watch: null, always: false }), { watch: null, always: false });
  const down = parseWatchView({ watch: { state: "down", gatewayId: "a", since: "2026-12-17T10:00:00Z", code: "unreachable", offer: { gatewayId: "b", name: "Backup" } }, always: true });
  assert.equal(down?.watch?.offer?.name, "Backup");
  assert.equal(parseWatchView({ watch: { state: "sideways", gatewayId: "a" }, always: true }), undefined);
  assert.equal(parseWatchView({ watch: null }), undefined);
  assert.deepEqual(offerNow(down), { offer: { gatewayId: "b", name: "Backup" }, always: true });
  assert.equal(offerNow(parseWatchView({ watch: { state: "up", gatewayId: "a", since: "" }, always: false })), undefined);
  assert.equal(offerNow(parseWatchView({ watch: { state: "down", gatewayId: "a", since: "" }, always: false })), undefined, "down with no one to offer");
  assert.equal(watchDot(down?.watch), "bad");
  assert.equal(watchDot({ state: "needs-key", gatewayId: "a", since: "" }), "key");
  assert.equal(watchDot(undefined), "ready");
});

test("the pill and the dock dot follow the watch", () => {
  const base = { assistant: "local" as const, enabled: true, name: "OmniRoute" };
  assert.equal(pillOf({ ...base, watch: { state: "down", gatewayId: "a", since: "" } }).key, "cs.pill.down");
  assert.equal(pillOf({ ...base, watch: { state: "needs-key", gatewayId: "a", since: "" } }).dot, "key");
  assert.equal(pillOf({ ...base, watch: { state: "up", gatewayId: "a", since: "" } }).key, "cs.pill.on");
  assert.equal(en("cs.pill.down", { name: "OmniRoute" }), "OmniRoute, not answering");
  assert.equal(dockState({ capable: true, quick: false, down: true }), "down");
  assert.equal(dockState({ capable: true, quick: false }), "ready");
  assert.equal(en("ch.offer.ask", { from: "OmniRoute", to: "Ollama" }), "OmniRoute stopped. Go on with Ollama?");
});

test("the model menu: routes in plain names, fusion marked slower, only what the gateway lists", () => {
  assert.equal(routeItem({ id: "auto:fast", group: "auto" }).name, "ch.menu.fast");
  assert.equal(routeItem({ id: "auto/smart", group: "auto" }).name, "ch.menu.smart");
  assert.equal(routeItem({ id: "fusion", group: "fusion" }).name, "ch.menu.fusion");
  assert.match(en("ch.menu.fusion"), /slower/);
  assert.equal(routeItem({ id: "auto/Cheap-Quick", group: "auto" }).name, "Cheap quick");
  const m = menuOf(["auto", "fusion", "auto:smart", "auto:fast", "llama3"], [{ id: "auto", group: "auto" }, { id: "fusion", group: "fusion" }, { id: "auto:smart", group: "auto" }, { id: "auto:fast", group: "auto" }]);
  assert.deepEqual(m.routes.map((r) => r.id), ["auto:fast", "auto:smart", "fusion"], "plain automatic is the first item of the menu itself, fusion last");
  assert.equal(menuOf(["llama3"], []).routes.length, 0, "a gateway without routes shows none");
});

test("the search over the full list is capped and says how many more", () => {
  const all = Array.from({ length: 500 }, (_, i) => `model-${i}`);
  const r = findModels(all, "");
  assert.equal(r.shown.length, 40);
  assert.equal(r.more, 460);
  assert.deepEqual(findModels(all, " MODEL-49 ").shown.slice(0, 2), ["model-49", "model-490"]);
  assert.deepEqual(findModels(all, "zzz"), { shown: [], more: 0 });
});

test("the button under the box names the model in plain words", () => {
  assert.deepEqual(modelLabel("", []), { key: "ch.menu.auto" });
  assert.deepEqual(modelLabel("auto", []), { key: "ch.menu.auto" });
  assert.deepEqual(modelLabel("auto:fast", []), { key: "ch.menu.fast" });
  assert.deepEqual(modelLabel("llama3", []), { text: "llama3" });
  assert.equal(en("ch.menu.auto"), "Automatic");
});

test("the test answer carries the routes, and an old answer has none", () => {
  const r = parseTest({ ok: true, models: ["auto", "llama3"], routes: [{ id: "auto", group: "auto" }, { id: "x", group: "nope" }] });
  assert.deepEqual(r, { ok: true, models: ["auto", "llama3"], routes: [{ id: "auto", group: "auto" }] });
  assert.deepEqual(parseTest({ ok: true, models: ["a"] }), { ok: true, models: ["a"], routes: [] });
});

test("the extra controls under the box stay open once opened", () => {
  assert.equal(parseMore("1"), true);
  assert.equal(parseMore("0"), false);
  assert.equal(parseMore(null), false);
});

test("after a restart the page waits until ZenArch is back", async () => {
  let t = 0;
  const calls: boolean[] = [];
  const answers = [true, false, false, true];
  const fake = (): Promise<Response> => { const up = answers.shift() ?? true; calls.push(up); return up ? Promise.resolve(new Response("{}")) : Promise.reject(new TypeError("down")); };
  const ok = await waitBack({ fetchFn: fake as typeof fetch, now: () => t, sleep: async (ms) => { t += ms; }, every: 1000 });
  assert.equal(ok, true);
  assert.deepEqual(calls, [true, false, false, true], "an answer before the server was seen gone does not count");
  const never = await waitBack({ fetchFn: (() => Promise.reject(new TypeError("down"))) as typeof fetch, now: () => t, sleep: async (ms) => { t += ms; }, maxMs: 5000 });
  assert.equal(never, false);
});
