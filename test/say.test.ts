// Short lines in the user's language (#169).
import assert from "node:assert/strict";
import { test } from "node:test";
import { say, systemLang } from "../src/cli/say.ts";

test("English always, whatever the system language", () => {
  assert.equal(systemLang({ LANG: "ar_DZ.UTF-8", LC_ALL: "ar_DZ" }), "en");
  assert.equal(systemLang({}), "en");
});

test("ZENARCH_LANG=ar chooses Arabic", () => {
  assert.equal(systemLang({ ZENARCH_LANG: "AR" }), "ar");
  assert.equal(systemLang({ ZENARCH_LANG: "en" }), "en");
  assert.equal(systemLang({ ZENARCH_LANG: "xx" }), "en");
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
