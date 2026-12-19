import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { translate } from "../ui/src/lib/i18n.ts";

// Audit 18/12/2026, section 3: Health and Needs you tell one truth.
test("a repair that only reports does not claim to need the user, and a failed poll is not a question", () => {
  for (const lang of ["en", "ar"] as const) {
    assert.doesNotMatch(translate(lang, "repair.result.told"), /hand|يدك/i);
    assert.doesNotMatch(translate(lang, "repair.seen.failed"), /question|answer|سؤال|أسئلة|جواب/i);
  }
});

test("Needs you names the repairs that wait for a yes instead of saying nothing needs you", () => {
  for (const file of ["NeedsYou.tsx", "NeedsTab.tsx"]) {
    const src = readFileSync(new URL(`../ui/src/components/${file}`, import.meta.url), "utf8");
    assert.match(src, /<RepairsWaiting n=\{repairs\}/, file);
    assert.match(src, /repairs > 0 \?/, `${file}: "Nothing needs you" is not shown while a repair waits`);
    assert.equal(src.split("<RepairsWaiting n={repairs}").length - 1, file === "NeedsTab.tsx" ? 2 : 1, `${file}: shown with other asks too`);
  }
  assert.equal(translate("en", "needs.repairs", { n: 2 }), "Repairs waiting for your yes: 2");
});

test("the empty inbox says what it holds: answered questions leave it", () => {
  assert.match(translate("en", "arrived.none"), /answered/);
  assert.notEqual(translate("ar", "arrived.none"), translate("en", "arrived.none"));
});
