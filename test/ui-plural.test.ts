import assert from "node:assert/strict";
import { test } from "node:test";
import { span } from "../ui/src/lib/format.ts";
import { translate } from "../ui/src/lib/i18n.ts";
import type { Key, Lang } from "../ui/src/lib/i18n.ts";
import { counted, listOf } from "../ui/src/lib/plural.ts";
import { blockerText } from "../ui/src/lib/server-text.ts";

const tr = (lang: Lang) => (key: Key, vars?: Record<string, string | number>) => translate(lang, key, vars);

test("English counts take the singular for one only", () => {
  assert.equal(counted("en", 1, "prompt"), "1 prompt");
  assert.equal(counted("en", 0, "session"), "0 sessions");
  assert.equal(counted("en", "1,234", "file"), "1,234 files");
  assert.equal(translate("en", "top.counts", { s: 1, a: 0 }), "1 session, 0 agents");
  assert.equal(translate("en", "policy.watching", { days: 1 }).includes("1 day left"), true);
});

test("Arabic counts follow its six plural forms", () => {
  assert.equal(counted("ar", 1, "session"), "جلسة واحدة");
  assert.equal(counted("ar", 2, "session"), "جلستان");
  assert.equal(counted("ar", 4, "session"), "4 جلسات");
  assert.equal(counted("ar", 7, "session"), "7 جلسات");
  assert.equal(counted("ar", 11, "day"), "11 يومًا");
  assert.equal(counted("ar", 100, "day"), "100 يوم");
  assert.equal(counted("ar", 0, "agent"), "0 وكيل");
  assert.equal(translate("ar", "top.counts", { s: 4, a: 0 }), "4 جلسات، 0 وكيل");
});

test("a value that is not a number is shown as it came", () => {
  assert.equal(counted("en", "many", "file"), "many");
  assert.equal(translate("en", "top.counts"), "{s|session}, {a|agent}");
});

test("lists use the Arabic comma in Arabic", () => {
  assert.equal(listOf("ar", ["a", "b"]), "a، b");
  assert.equal(listOf("en", ["a", "b"]), "a, b");
});

test("long spans read in one plain unit", () => {
  assert.equal(span(40, tr("en")), "40 min");
  assert.equal(span(25 * 60 + 10, tr("en")), "25 h");
  assert.equal(span(3019, tr("en")), "2 days");
  assert.equal(span(3019, tr("ar")), "يومان");
  assert.equal(span(1, tr("ar")), "دقيقة واحدة");
  assert.equal(blockerText("silent for 3019 min", tr("en")), "silent for 2 days");
  assert.equal(blockerText("silent for 40 min", tr("ar")), "صامتة منذ 40 دقيقة");
});
