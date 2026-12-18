// The chat in three sizes (P6-135): the first size, what a key does, the unread count and the saved size.
import assert from "node:assert/strict";
import { test } from "node:test";
import { SIDE_MIN_WIDTH, dockState, escapeSize, expandSize, isChatKey, parseChatSize, shownSize, sizeNow, toggleSize, unreadSince } from "../ui/src/lib/chat-size.ts";
import { dockAr, dockEn } from "../ui/src/lib/i18n-dock.ts";
import { parsePrefs } from "../ui/src/lib/prefs.ts";
import { SHORTCUTS } from "../ui/src/lib/welcome.ts";

test("the first time: side when a model or a live chat is there, else min; a saved size wins", () => {
  assert.equal(sizeNow(undefined, true), "side");
  assert.equal(sizeNow(undefined, false), "min");
  assert.equal(sizeNow("full", false), "full");
  assert.equal(sizeNow("min", true), "min");
});

test("Escape leaves the full page only; the shortcut opens at the side and folds an open chat", () => {
  assert.equal(escapeSize("full"), "side");
  assert.equal(escapeSize("side"), "side");
  assert.equal(escapeSize("min"), "min");
  assert.equal(toggleSize("min"), "side");
  assert.equal(toggleSize("side"), "min");
  assert.equal(toggleSize("full"), "min");
  assert.equal(expandSize("side"), "full");
  assert.equal(expandSize("full"), "side");
});

test("the shortcut is Ctrl or Cmd with a full stop, and nothing else", () => {
  const e = { key: ".", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false };
  assert.equal(isChatKey({ ...e, ctrlKey: true }), true);
  assert.equal(isChatKey({ ...e, metaKey: true }), true);
  assert.equal(isChatKey(e), false);
  assert.equal(isChatKey({ ...e, ctrlKey: true, shiftKey: true }), false);
  assert.equal(isChatKey({ ...e, ctrlKey: true, altKey: true }), false);
  assert.equal(isChatKey({ ...e, ctrlKey: true, key: "k" }), false);
  assert.ok(SHORTCUTS.some((x) => x.what === "keys.chat" && x.keys.join("+") === "Ctrl+."), "it is in the shortcuts help");
});

test("unread: only replies after the last time the chat was in view", () => {
  const at = (s: number): string => new Date(s).toISOString();
  const m = [{ dir: "in" as const, at: at(1000) }, { dir: "out" as const, at: at(2000) }, { dir: "out" as const, at: at(3000) }, { dir: "in" as const, at: at(4000) }, { dir: "out" as const, at: "bad" }];
  assert.equal(unreadSince(m, 0), 2, "your own messages and a bad time do not count");
  assert.equal(unreadSince(m, 2000), 1);
  assert.equal(unreadSince(m, 5000), 0);
  assert.equal(unreadSince([], 0), 0);
});

test("the dot on the button: ready, can start a chat, or not connected", () => {
  assert.equal(dockState({ capable: true, quick: false }), "ready");
  assert.equal(dockState({ capable: false, quick: true }), "start");
  assert.equal(dockState({ capable: false, quick: false }), "off");
});

test("the saved size: only the three sizes are read, anything else is as if unset", () => {
  assert.equal(parseChatSize("side"), "side");
  assert.equal(parseChatSize("huge"), undefined);
  assert.equal(parseChatSize(3), undefined);
  assert.equal(parsePrefs('{"chat":"full"}').chat, "full");
  assert.equal(parsePrefs('{"chat":"x"}').chat, undefined);
  assert.equal("chat" in parsePrefs("{}"), false);
  assert.equal(SIDE_MIN_WIDTH, 900);
});

test("every dock text exists in English and Arabic", () => {
  assert.deepEqual(Object.keys(dockAr).sort(), Object.keys(dockEn).sort());
  for (const v of [...Object.values(dockEn), ...Object.values(dockAr)]) assert.ok(v.trim() !== "");
});

test("narrow window (P6-163): the side panel is a drawer, folded until opened; the saved size and other sizes stay", () => {
  assert.equal(shownSize("side", true, true), "min", "below 900 px a shut drawer never covers the page");
  assert.equal(shownSize("side", true, false), "side", "opened by the person");
  assert.equal(shownSize("side", false, true), "side", "a wide window makes room and shows its panel");
  assert.equal(shownSize("full", true, true), "full");
  assert.equal(shownSize("min", true, false), "min");
});
