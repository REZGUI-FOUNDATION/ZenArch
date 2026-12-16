import assert from "node:assert/strict";
import { test } from "node:test";
import { channelsOf, fetchArrived, filterChannel, groupsOf, markArrived, parseArrived, splitChannel } from "../ui/src/lib/arrived.ts";
import type { ArrivedItem, ItemKind } from "../ui/src/lib/arrived.ts";

const item = (id: string, kind: ItemKind, channel: string, todo = false, read = false): ArrivedItem => ({ id, kind, channel, title: `T ${id}`, at: "2026-12-16T10:00:00Z", label: "S2", todo, read });
const all = [item("decision:1", "decision", "decisions", true), item("message:a", "message", "channel:telegram"), item("webhook:b", "webhook", "hook:ci", false, true), item("capture:c", "capture", "capture:phone"), item("message:d", "message", "channel:telegram", false, true)];

test("parse keeps good rows and drops broken ones; not an inbox is undefined", () => {
  const v = parseArrived({ items: [...all, { id: 1 }, null, { ...all[0], kind: "other" }], more: 3 })!;
  assert.equal(v.items.length, 5);
  assert.equal(v.more, 3);
  assert.equal(parseArrived({ nope: 1 }), undefined);
  assert.equal(parseArrived(null), undefined);
});

test("the channels, the filter and the three groups", () => {
  assert.deepEqual(channelsOf(all), ["decisions", "channel:telegram", "hook:ci", "capture:phone"]);
  assert.deepEqual(filterChannel(all, "channel:telegram").map((i) => i.id), ["message:a", "message:d"]);
  assert.equal(filterChannel(all, undefined).length, 5);
  const g = groupsOf(all);
  assert.deepEqual([g.todo.map((i) => i.id), g.unread.map((i) => i.id), g.read.map((i) => i.id)], [["decision:1"], ["message:a", "capture:c"], ["webhook:b", "message:d"]]);
  assert.equal(g.todo.length + g.unread.length + g.read.length, all.length, "each item once");
});

test("a channel id splits into family and name", () => {
  assert.deepEqual(splitChannel("decisions"), { family: "decisions", name: "" });
  assert.deepEqual(splitChannel("hook:ci"), { family: "hook", name: "ci" });
  assert.deepEqual(splitChannel("channel:telegram"), { family: "channel", name: "telegram" });
  assert.deepEqual(splitChannel("weird:x"), { family: "other", name: "weird:x" });
});

test("fetch and mark: the routes, the body, the server's reason, a dead network", async () => {
  const seen: string[] = [];
  const ok = (async (u: string | URL | Request, init?: RequestInit) => { seen.push(`${String(u)} ${init?.method ?? "GET"} ${init?.body ?? ""}`); return new Response(JSON.stringify(String(u).endsWith("read") ? { ok: true } : { items: all, more: 0 })); }) as typeof fetch;
  assert.equal((await fetchArrived(ok))?.items.length, 5);
  assert.deepEqual(await markArrived("message:a", true, ok), { ok: true });
  assert.deepEqual(seen, ["/api/inbox GET ", '/api/inbox/read POST {"id":"message:a","read":true}']);
  const no = (async () => new Response(JSON.stringify({ error: "a decision cannot be marked read" }), { status: 400 })) as typeof fetch;
  assert.deepEqual(await markArrived("decision:1", true, no), { ok: false, why: "a decision cannot be marked read" });
  const down = (async () => { throw new Error("offline"); }) as typeof fetch;
  assert.equal(await fetchArrived(down), undefined);
  assert.deepEqual(await markArrived("x", true, down), { ok: false, why: "offline" });
});
