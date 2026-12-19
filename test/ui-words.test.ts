import assert from "node:assert/strict";
import { test } from "node:test";
import { clock, count, duration, percent } from "../ui/src/lib/format.ts";
import { browserLang, dirOf, translate } from "../ui/src/lib/i18n.ts";

test("words come in both languages, with values filled in", () => {
  assert.equal(translate("en", "tab.quota"), "Cost & quota");
  assert.equal(translate("ar", "state.needs"), "يحتاجك");
  assert.equal(translate("en", "time.minutes", { n: 7 }), "7 min");
  assert.equal(translate("en", "time.minutes"), "{n} min");
});

test("first run follows the browser language; Arabic is right to left", () => {
  assert.equal(browserLang(["ar-DZ", "fr"]), "ar");
  assert.equal(browserLang(["fr-FR", "ar"]), "en");
  assert.equal(browserLang([]), "en");
  assert.equal(dirOf("ar"), "rtl");
  assert.equal(dirOf("en"), "ltr");
});

test("durations are short and honest", () => {
  assert.equal(duration(-5, "en"), "under a minute");
  assert.equal(duration(59_999, "en"), "under a minute");
  assert.equal(duration(12 * 60_000, "en"), "12 min");
  assert.equal(duration(185 * 60_000, "en"), "3 h 05 min");
  assert.equal(duration(3 * 86_400_000, "en"), "3 days");
  assert.equal(duration(2 * 86_400_000, "ar"), "يومان");
  assert.equal(duration(12 * 60_000, "ar"), "12 د");
});

test("numbers keep Latin digits in Arabic, and a percentage is never rounded up", () => {
  assert.doesNotMatch(count(1234, "ar"), /[٠-٩]/);
  assert.match(count(1234, "ar"), /1.?234/);
  assert.match(percent(42.9, "en"), /^42\s?%$/);
  assert.match(percent(42.9, "ar"), /42/);
  const at = Date.parse("2026-12-13T09:05:00Z");
  assert.match(clock("2026-12-13T09:05:00Z", "en", at), /\d\d:\d\d/);
  assert.equal(clock("not a date", "en"), "not a date");
});
