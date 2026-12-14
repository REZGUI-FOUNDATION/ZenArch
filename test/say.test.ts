// Short lines in the user's language (#169).
import assert from "node:assert/strict";
import { test } from "node:test";
import { say, systemLang } from "../src/cli/say.ts";

test("systemLang: Arabic locales give ar, others en", () => {
  assert.equal(systemLang({}, "ar-DZ"), "ar");
  assert.equal(systemLang({}, "ar"), "ar");
  assert.equal(systemLang({}, "fr-FR"), "en");
  assert.equal(systemLang({}, "en-US"), "en");
  assert.equal(systemLang({ LANG: "ar_DZ.UTF-8" }, "en-US"), "ar");
  assert.equal(systemLang({ LC_ALL: "C" }, "ar-DZ"), "en");
  assert.equal(systemLang({}, "arn-CL"), "en");
});

test("ZENARCH_LANG overrides the system", () => {
  assert.equal(systemLang({ ZENARCH_LANG: "AR", LANG: "en_US" }, "en-US"), "ar");
  assert.equal(systemLang({ ZENARCH_LANG: "en" }, "ar-DZ"), "en");
  assert.equal(systemLang({ ZENARCH_LANG: "xx" }, "ar-DZ"), "ar");
});

test("say gives one line in the chosen language", () => {
  const saved = process.env["ZENARCH_LANG"];
  try {
    process.env["ZENARCH_LANG"] = "ar";
    assert.equal(say("open"), "ZenArch مفتوح في متصفحك.");
    assert.match(say("running", "3701"), /3701/);
    process.env["ZENARCH_LANG"] = "en";
    assert.equal(say("stopped"), "ZenArch stopped.");
    assert.equal(say("portBusy", "4000"), "Port 4000 is busy. Run zenarch without --port to pick a free one.");
    for (const k of ["open", "notRunning", "portsBusy"] as const) assert.ok(!say(k).includes("\n"));
  } finally {
    if (saved === undefined) delete process.env["ZENARCH_LANG"];
    else process.env["ZENARCH_LANG"] = saved;
  }
});
