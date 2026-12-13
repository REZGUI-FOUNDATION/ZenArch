import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_PREFS, parsePrefs, shouldNotify, themeAttr, visibleTabs } from "../ui/src/lib/prefs.ts";

test("preferences fall back field by field and Settings cannot be turned off", () => {
  assert.deepEqual(parsePrefs(null), DEFAULT_PREFS);
  assert.deepEqual(parsePrefs("{oops"), DEFAULT_PREFS);
  assert.deepEqual(parsePrefs(`{"theme":"dark","level":"x","lang":"ar","tabsOff":["agents","settings","nope"]}`),
    { theme: "dark", level: "seat", lang: "ar", tabsOff: ["agents"], notify: false });
  assert.equal(parsePrefs(`{"notify":true}`).notify, true);
  assert.equal(parsePrefs(`{"notify":"yes"}`).notify, false);
  assert.equal(themeAttr("system"), undefined);
  assert.equal(themeAttr("light"), "light");
});

test("each level shows its tabs; turned-off tabs are hidden, Settings never", () => {
  assert.deepEqual(visibleTabs("seat", []), ["command", "sessions", "agents", "quota", "settings"]);
  assert.ok(visibleTabs("ops", []).includes("security"));
  assert.deepEqual(visibleTabs("hq", ["agents", "quota"]), ["command", "sessions", "security", "settings"]);
});

test("notifications: only when on and when more things wait than before", () => {
  assert.equal(shouldNotify(false, 0, 2), false);
  assert.equal(shouldNotify(true, 0, 2), true);
  assert.equal(shouldNotify(true, 2, 2), false);
  assert.equal(shouldNotify(true, 3, 1), false);
});

test("assistant choice: only a known value is kept", () => {
  assert.equal(parsePrefs(`{"assistant":"claude-channels"}`).assistant, "claude-channels");
  assert.equal(parsePrefs(`{"assistant":"local"}`).assistant, "local");
  assert.equal(parsePrefs(`{"assistant":"gpt"}`).assistant, undefined);
});
