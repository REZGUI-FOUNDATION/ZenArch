import assert from "node:assert/strict";
import { test } from "node:test";
import { translate } from "../ui/src/lib/i18n.ts";

test("the Settings header says where each part is kept: General in the browser, the rest by ZenArch (audit section 3)", () => {
  assert.equal(translate("en", "settings.local"), "General is kept in this browser; the other sections are saved by ZenArch on this computer.");
  for (const lang of ["en", "ar"] as const) assert.doesNotMatch(translate(lang, "settings.local"), /only|Nothing is sent|فقط|لا يُرسل/);
});
