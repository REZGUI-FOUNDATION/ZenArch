// Task P6-063: the bots registry in the Agents tab parses the server's list and leaves out bad entries.
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseBots, removeBot } from "../ui/src/lib/bots.ts";

const bot = { id: "release-notes", name: "Release notes bot", channel: "channel:telegram", owner: "human", capabilities: ["send-message"], autonomy: "ask", ceiling: "L2" };

test("bots: good profiles parse; a bad ceiling, autonomy or capability list is left out", () => {
  assert.deepEqual(parseBots({ bots: [bot] }), [bot]);
  assert.deepEqual(parseBots({ bots: [{ ...bot, ceiling: "L3" }, { ...bot, autonomy: "always" }, { ...bot, capabilities: [1] }, null] }), []);
  assert.deepEqual(parseBots({}), []);
  assert.deepEqual(parseBots(null), []);
});

test("bots: removing posts the id and reports the server's reason", async () => {
  let sent = "";
  const ok = (async (_u: string, init?: RequestInit) => { sent = String(init?.body); return new Response(JSON.stringify({ bots: [] }), { status: 200 }); }) as typeof fetch;
  assert.deepEqual(await removeBot("release-notes", ok), { ok: true, bots: [] });
  assert.deepEqual(JSON.parse(sent), { id: "release-notes" });
  const no = (async () => new Response(JSON.stringify({ error: "unknown bot" }), { status: 404 })) as typeof fetch;
  assert.deepEqual(await removeBot("x", no), { ok: false, why: "unknown bot" });
});
