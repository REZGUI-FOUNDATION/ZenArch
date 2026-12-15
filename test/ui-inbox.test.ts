import assert from "node:assert/strict";
import { test } from "node:test";
import { follow, inbox, inboxKey, pageTitle, stepFrom } from "../ui/src/lib/inbox.ts";
import type { Entry } from "../ui/src/lib/inbox.ts";
import type { Ask } from "../ui/src/lib/needs.ts";
import type { Decision } from "../ui/src/lib/decisions.ts";

const now = Date.parse("2026-12-15T12:00:00Z");
const dec = (id: string, agoS: number): Decision => ({ id, ts: new Date(now - agoS * 1000).toISOString(), expires: new Date(now + 60_000).toISOString(), tool: "Bash", input: "ls" });
const ask = (key: string, waitMs?: number): Ask => ({ key, who: key, reason: "input", ...(waitMs === undefined ? {} : { item: { session: key, reason: "input", waitingMs: waitMs } as Ask["item"] & object }) });
const waitOf = (a: Ask) => a.item?.waitingMs;

test("inbox: decisions and asks in one list, the longest wait first; no known wait goes last", () => {
  const list = inbox([dec("d1", 30), dec("d2", 300)], [ask("s:a", 120_000), ask("c:co"), ask("s:b", 600_000)], now, waitOf);
  assert.deepEqual(list.map((e) => e.key), ["s:b", "d:d2", "s:a", "d:d1", "c:co"]);
  assert.equal(list[1]?.waitMs, 300_000);
  assert.equal(list[4]?.waitMs, undefined);
});

test("inbox: the same input in any order gives the same list; a bad timestamp has no wait", () => {
  const a = inbox([dec("d1", 30), dec("d2", 30)], [ask("s:z", 30_000)], now, waitOf);
  const b = inbox([dec("d2", 30), dec("d1", 30)], [ask("s:z", 30_000)], now, waitOf);
  assert.deepEqual(a, b);
  assert.equal(inbox([{ ...dec("x", 1), ts: "nonsense" }], [], now, waitOf)[0]?.waitMs, undefined);
});

const e = (key: string): Entry => ({ type: "ask", key, ask: ask(key) });

test("inbox: the selection stays on its entry; once answered it moves to the one that took its place", () => {
  const before = [e("a"), e("b"), e("c")];
  assert.equal(follow(before, [e("c"), e("a"), e("b")], "b"), "b");
  assert.equal(follow(before, [e("a"), e("c")], "b"), "c", "b answered: c comes next");
  assert.equal(follow(before, [e("a"), e("b")], "c"), "b", "the last one answered: the new last");
  assert.equal(follow(before, [e("x")], undefined), "x", "nothing chosen: the first");
  assert.equal(follow(before, [], "a"), undefined);
});

test("inbox: next and previous stay inside the list", () => {
  const list = [e("a"), e("b"), e("c")];
  assert.equal(stepFrom(list, "a", 1), "b");
  assert.equal(stepFrom(list, "c", 1), "c");
  assert.equal(stepFrom(list, "a", -1), "a");
  assert.equal(stepFrom(list, "gone", 1), "a");
  assert.equal(stepFrom([], "a", 1), undefined);
});

test("inbox: the browser tab title starts with the count of what waits, and drops it at zero (P2-042)", () => {
  assert.equal(pageTitle(3, "Needs you"), "(3) Needs you · ZenArch");
  assert.equal(pageTitle(0, "Sessions"), "Sessions · ZenArch");
});

test("inbox: single keys move, allow and deny; never with a modifier, while typing or under a dialog (P2-043)", () => {
  const k = (key: string, mod: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean }> = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, ...mod });
  assert.equal(inboxKey(k("j"), false, false), "next");
  assert.equal(inboxKey(k("ArrowUp"), false, false), "prev");
  assert.equal(inboxKey(k("A"), false, false), "allow");
  assert.equal(inboxKey(k("d"), false, false), "deny");
  assert.equal(inboxKey(k("x"), false, false), undefined);
  assert.equal(inboxKey(k("a", { ctrlKey: true }), false, false), undefined);
  assert.equal(inboxKey(k("a"), true, false), undefined);
  assert.equal(inboxKey(k("a"), false, true), undefined);
});
