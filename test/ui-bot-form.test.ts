// Task P6-073: the bot form says what is wrong before it sends, and sends only a profile the server takes.
import assert from "node:assert/strict";
import { test } from "node:test";

import { ACTION_KINDS } from "../src/core/autonomy.ts";
import { BOT_CEILINGS, checkBotProfile } from "../src/core/bot-profile.ts";
import { BOT_KINDS, CEILINGS, EMPTY, draftOf, fetchHooks, hookChoices, idFrom, PLUGIN, problems, profileOf, saveBot } from "../ui/src/lib/bot-form.ts";
import type { Draft } from "../ui/src/lib/bot-form.ts";
import type { Bot } from "../ui/src/lib/bots.ts";

const bot: Bot = { id: "release-notes", name: "Release notes bot", channel: "channel:telegram", owner: "agent:acme/writer", capabilities: ["read", "send-message"], autonomy: "ask", ceiling: "L2" };
const good: Draft = { ...EMPTY, id: "notes", name: "Notes" };

test("the kinds and the levels are the core's", () => {
  assert.deepEqual([...BOT_KINDS], [...ACTION_KINDS]);
  assert.deepEqual([...CEILINGS], [...BOT_CEILINGS]);
});

test("a new bot starts strict: no channel, nothing allowed, asks for everything, reads at most", () => {
  assert.deepEqual(profileOf(good), { profile: 1, id: "notes", name: "Notes", channel: "none", owner: "human", capabilities: [], autonomy: "ask", ceiling: "L0" });
});

test("a saved bot goes through the form unchanged, its owner included", () => {
  assert.deepEqual(profileOf(draftOf(bot)), { profile: 1, ...bot });
  const hook = { ...bot, channel: "hook:0b9c1f9e-0000-4000-8000-000000000000" };
  assert.deepEqual(profileOf(draftOf(hook)), { profile: 1, ...hook });
});

test("the form and the server agree on what is wrong", () => {
  const drafts: Draft[] = [good, { ...good, name: " " }, { ...good, name: "x".repeat(81) }, { ...good, id: "" }, { ...good, id: "Notes" }, { ...good, id: "1a" }, { ...good, id: "a".repeat(41) },
    { ...good, pick: PLUGIN }, { ...good, pick: PLUGIN, plugin: "Telegram" }, { ...good, pick: PLUGIN, plugin: " telegram " }, { ...good, capabilities: [...BOT_KINDS].reverse() }];
  for (const d of drafts) assert.equal(Object.keys(problems(d)).length === 0, checkBotProfile(profileOf(d)).ok, JSON.stringify(d));
  assert.deepEqual(problems({ ...good, id: "" }), { id: "bots.bad.id" });
  assert.deepEqual(problems(good, ["notes"]), { id: "bots.bad.taken" });
});

test("an id comes from the name when it can", () => {
  for (const [name, id] of [["Release notes bot", "release-notes-bot"], ["  Été 2026! ", "ete-2026"], ["42 bots", "bots"], ["روبوت", ""]] as const) assert.equal(idFrom(name), id, name);
  const long = idFrom(`${"a".repeat(39)} b`);
  assert.equal(long, "a".repeat(39));
});

test("only live webhook connections are offered as channels, and a failed read offers none", async () => {
  const connections = [{ id: "1", name: "CI", kind: "webhook" }, { id: "2", name: "Old", kind: "webhook", revoked: "x" }, { id: "3", name: "Tool", kind: "tool" }, null];
  assert.deepEqual(hookChoices({ connections }), [{ channel: "hook:1", name: "CI" }]);
  assert.deepEqual(hookChoices(null), []);
  assert.deepEqual(await fetchHooks((async () => { throw new Error("down"); }) as typeof fetch), []);
});

test("saving posts the profile to add or change, and the server's answer is what shows", async () => {
  const seen: [string, unknown][] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => { seen.push([String(url), JSON.parse(String(init?.body))]); return new Response(JSON.stringify({ bot: { profile: 1, ...bot } })); }) as typeof fetch;
  assert.deepEqual(await saveBot(false, draftOf(bot), f), { ok: true, bot });
  assert.deepEqual(await saveBot(true, draftOf(bot), f), { ok: true, bot });
  assert.deepEqual(seen, [["/api/bots", { profile: 1, ...bot }], ["/api/bots/change", { profile: 1, ...bot }]]);
  const reply = (status: number, body: string) => (async () => new Response(body, { status })) as typeof fetch;
  assert.deepEqual(await saveBot(true, good, reply(404, '{"error":"unknown bot"}')), { ok: false, why: "unknown bot" });
  assert.deepEqual(await saveBot(true, good, reply(403, "no")), { ok: false, why: "HTTP 403" });
  for (const odd of ["{}", "null", "x"]) assert.deepEqual(await saveBot(true, good, reply(200, odd)), { ok: false });
});
