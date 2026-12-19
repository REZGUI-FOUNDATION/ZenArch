import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { translate } from "../ui/src/lib/i18n.ts";
import { hiddenAtLevel } from "../ui/src/lib/prefs.ts";

test("Settings says which checked tabs the current level hides, and where they appear (audit section 3)", () => {
  assert.deepEqual(hiddenAtLevel("seat", []), { tabs: ["tasks", "plans", "health", "security"], from: "ops" });
  assert.deepEqual(hiddenAtLevel("seat", ["tasks", "plans", "health", "security"]), undefined, "a tab turned off is not hidden by the level");
  assert.equal(hiddenAtLevel("ops", []), undefined);
  assert.equal(hiddenAtLevel("hq", []), undefined);
  assert.equal(translate("en", "settings.tabsLevel", { level: "Central Command", tabs: "Tasks", from: "Operations room" }), "At the Central Command level these tabs are not shown: Tasks. They appear in Operations room.");
});

test("the page subtitle follows the level; it is not always Central Command", () => {
  const bar = readFileSync(new URL("../ui/src/components/TopBar.tsx", import.meta.url), "utf8");
  assert.match(bar, /t\(`level\.\$\{level\}`\)\}<\/p>/);
  assert.notEqual(translate("en", "top.waitNone"), translate("en", "level.seat"));
});
