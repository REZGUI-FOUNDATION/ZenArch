import assert from "node:assert/strict";
import { test } from "node:test";
import { ar } from "../ui/src/lib/i18n-ar.ts";
import { translate } from "../ui/src/lib/i18n.ts";

test("Arabic has one name for godmode: الوضع المطلق (P6-163)", () => {
  const latin = Object.entries(ar).filter(([, v]) => /god\s?mode/i.test(v)).map(([k]) => k);
  assert.deepEqual(latin, []);
  assert.equal(translate("ar", "gm.label"), "الوضع المطلق");
  assert.match(translate("ar", "plan.godmode"), /^الوضع المطلق/);
  assert.match(translate("ar", "mode.godYes"), /الوضع المطلق/);
  assert.equal(translate("en", "gm.label"), "Godmode");
});
