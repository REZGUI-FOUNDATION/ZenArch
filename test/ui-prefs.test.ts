import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_PREFS, parsePrefs, themeAttr, visibleTabs } from "../ui/src/lib/prefs.ts";

test("preferences fall back field by field and Settings cannot be turned off", () => {
  assert.deepEqual(parsePrefs(null), DEFAULT_PREFS);
  assert.deepEqual(parsePrefs("{oops"), DEFAULT_PREFS);
  assert.deepEqual(parsePrefs(`{"theme":"dark","level":"x","lang":"ar","tabsOff":["agents","settings","nope"]}`),
    { theme: "dark", level: "seat", lang: "ar", tabsOff: ["agents"], notify: false, sound: false, muted: [], pinned: [], voice: false });
  assert.equal(parsePrefs(`{"notify":true}`).notify, true);
  assert.equal(parsePrefs(`{"notify":"yes"}`).notify, false);
  assert.equal(parsePrefs(`{"sound":true}`).sound, true);
  assert.equal(parsePrefs(`{"sound":1}`).sound, false);
  assert.equal(themeAttr("system"), undefined);
  assert.equal(themeAttr("light"), "light");
});

test("each level shows its tabs; turned-off tabs are hidden, Settings never", () => {
  assert.deepEqual(visibleTabs("seat", []), ["command", "needs", "sessions", "agents", "quota", "settings"]);
  assert.ok(visibleTabs("ops", []).includes("security"));
  assert.ok(visibleTabs("ops", []).includes("health") && !visibleTabs("seat", []).includes("health"), "its sign opens it at the first level");
  assert.deepEqual(visibleTabs("hq", ["agents", "quota"]), ["command", "needs", "sessions", "tasks", "plans", "health", "security", "settings"]);
  assert.ok(visibleTabs("ops", []).includes("tasks") && !visibleTabs("seat", []).includes("tasks"), "the seat stays light");
});

test("assistant choice: only a known value is kept", () => {
  assert.equal(parsePrefs(`{"assistant":"claude-channels"}`).assistant, "claude-channels");
  assert.equal(parsePrefs(`{"assistant":"local"}`).assistant, "local");
  assert.equal(parsePrefs(`{"assistant":"gpt"}`).assistant, undefined);
});
