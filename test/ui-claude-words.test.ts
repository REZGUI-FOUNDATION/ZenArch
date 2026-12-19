import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { translate } from "../ui/src/lib/i18n.ts";

test("Settings names the Claude choice by what it is now, and the channel command waits behind Advanced (audit item 2.7)", () => {
  assert.equal(translate("en", "welcome.channels"), "Claude Code on this computer (no terminal)");
  for (const lang of ["en", "ar"] as const) assert.doesNotMatch(translate(lang, "welcome.channels"), /channel|قنوات|القناة/i);
  assert.notEqual(translate("ar", "connect.advanced"), translate("en", "connect.advanced"));
  const card = readFileSync(new URL("../ui/src/components/ConnectClaude.tsx", import.meta.url), "utf8");
  const details = card.indexOf("<details className=\"mt-3");
  assert.ok(details > 0 && card.indexOf("zenarch channel --yes") > details, "the terminal command is inside the Advanced disclosure");
});
