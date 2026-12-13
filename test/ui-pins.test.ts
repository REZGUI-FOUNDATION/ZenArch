import assert from "node:assert/strict";
import { test } from "node:test";
import type { Ask } from "../ui/src/lib/needs.ts";
import { MAX_IDS, parseIds, pinFirst, splitMuted, toggleId } from "../ui/src/lib/pins.ts";
import { parsePrefs } from "../ui/src/lib/prefs.ts";

const ask = (session: string): Ask => ({ key: `s:${session}`, who: session, reason: "permission", item: { session, reason: "permission", since: "t", waitingMs: 1 } });
const agentAsk: Ask = { key: "a:x", who: "Builder", reason: "approval" };

test("stored id lists are parsed safely, de-duplicated and capped", () => {
  assert.deepEqual(parseIds("x"), []);
  assert.deepEqual(parseIds(["a", 3, "", "a", null, "b"]), ["a", "b"]);
  assert.equal(parseIds(Array.from({ length: 300 }, (_, i) => `s${i}`)).length, MAX_IDS);
  assert.deepEqual(parsePrefs(`{"muted":["a"],"pinned":"no"}`).pinned, []);
  assert.deepEqual(parsePrefs(`{"muted":["a"]}`).muted, ["a"]);
});

test("toggling adds or removes an id, and a full list drops its oldest", () => {
  assert.deepEqual(toggleId(["a"], "b"), ["a", "b"]);
  assert.deepEqual(toggleId(["a", "b"], "a"), ["b"]);
  const full = Array.from({ length: MAX_IDS }, (_, i) => `s${i}`);
  const next = toggleId(full, "new");
  assert.equal(next.length, MAX_IDS);
  assert.equal(next[0], "s1");
  assert.equal(next.at(-1), "new");
});

test("muted sessions leave the list but are kept apart; agent asks are never muted", () => {
  const r = splitMuted([ask("a"), ask("b"), agentAsk], ["b"]);
  assert.deepEqual(r.shown.map((x) => x.key), ["s:a", "a:x"]);
  assert.deepEqual(r.muted.map((x) => x.key), ["s:b"]);
});

test("pinned sessions go first and the rest keep their order", () => {
  const asks = [ask("a"), ask("b"), agentAsk, ask("c")];
  assert.deepEqual(pinFirst(asks, ["c", "b"], (x) => x.item?.session).map((x) => x.key), ["s:b", "s:c", "s:a", "a:x"]);
  assert.deepEqual(pinFirst(asks, [], (x) => x.item?.session), asks);
});
