import assert from "node:assert/strict";
import { test } from "node:test";
import { TLS_HOW as HOW } from "../ui/src/lib/phone.ts";
import { translate } from "../ui/src/lib/i18n.ts";

test("the user view says coming, never a phase number (P6-163)", () => {
  for (const lang of ["en", "ar"] as const) {
    for (const key of ["road.coming", "soon.phase", "map.ghostPlanned"] as const) assert.doesNotMatch(translate(lang, key, { n: 7 }), /7|phase|المرحلة/i, `${lang} ${key}`);
  }
});

test("an unset HTTPS certificate says what it is for and links to the steps", () => {
  assert.match(translate("en", "phone.tls.only"), /only/);
  assert.match(translate("ar", "phone.tls.only"), /إلا/);
  assert.equal(HOW, "https://github.com/REZGUI-FOUNDATION/ZenArch/blob/main/docs/phone.md#what-needs-https");
});
