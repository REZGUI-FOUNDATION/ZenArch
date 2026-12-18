import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePrefs } from "../ui/src/lib/prefs.ts";
import { moveTab, openTab, SETTINGS_TABS, settingsTabs } from "../ui/src/lib/settings-tabs.ts";
import { translate } from "../ui/src/lib/i18n.ts";
import type { Key } from "../ui/src/lib/i18n.ts";

test("the PC sees every sub-tab; a phone only the ones with cards for it", () => {
  assert.deepEqual(settingsTabs(true), [...SETTINGS_TABS]);
  assert.deepEqual(settingsTabs(false), ["general", "notify", "system"]);
});

test("which tab opens: the share card asked for, then the saved one if offered, then the first", () => {
  assert.equal(openTab(undefined, true, false), "general");
  assert.equal(openTab("policy", true, false), "policy");
  assert.equal(openTab("policy", false, false), "general", "a PC-only tab is not opened on a phone");
  assert.equal(openTab("agents", true, true), "system");
});

test("arrows follow the reading direction, wrap round, and Home and End jump", () => {
  const t = settingsTabs(true);
  assert.equal(moveTab(t, "general", "ArrowRight", false), "assistant");
  assert.equal(moveTab(t, "general", "ArrowRight", true), "system", "right to left: right goes back");
  assert.equal(moveTab(t, "general", "ArrowLeft", false), "system");
  assert.equal(moveTab(t, "system", "ArrowRight", false), "general");
  assert.equal(moveTab(t, "policy", "Home", false), "general");
  assert.equal(moveTab(t, "policy", "End", true), "system");
  assert.equal(moveTab(t, "policy", "a", false), undefined);
});

test("the last tab is remembered in the preferences, and a bad value is dropped", () => {
  assert.equal(parsePrefs(JSON.stringify({ settingsTab: "policy" })).settingsTab, "policy");
  assert.equal(parsePrefs(JSON.stringify({ settingsTab: "nope" })).settingsTab, undefined);
  assert.equal(parsePrefs(null).settingsTab, undefined);
});

test("every tab has a name in both languages", () => {
  for (const id of SETTINGS_TABS) {
    const k = `settings.tab.${id}` as Key;
    assert.notEqual(translate("ar", k), translate("en", k));
  }
});

test("up and down move through the vertical list, in either reading direction", () => {
  const t = settingsTabs(true);
  assert.equal(moveTab(t, "general", "ArrowDown", false), "assistant");
  assert.equal(moveTab(t, "general", "ArrowDown", true), "assistant");
  assert.equal(moveTab(t, "general", "ArrowUp", false), "system");
});
