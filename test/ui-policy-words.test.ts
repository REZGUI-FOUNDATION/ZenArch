import assert from "node:assert/strict";
import { test } from "node:test";
import { translate } from "../ui/src/lib/i18n.ts";
import type { Key, Lang } from "../ui/src/lib/i18n.ts";
import { commandHead, isTempFolder, ruleName } from "../ui/src/lib/policy-words.ts";

const tr = (lang: Lang) => (key: Key, vars?: Record<string, string | number>) => translate(lang, key, vars);

test("a fixed deny rule reads by its name; an unknown rule keeps its code (P6-163)", () => {
  assert.equal(ruleName("D4", tr("en")), "Turning ZenArch's protection off");
  assert.equal(ruleName("D2", tr("ar")), "تغيير سجلات ZenArch أو أجوبته أو سجل التدقيق");
  assert.equal(ruleName("L3:bash", tr("en")), "L3:bash");
});

test("a long remembered command shows its first line and how many more", () => {
  assert.deepEqual(commandHead("npm test"), { head: "npm test", more: 0, cut: false });
  const c = commandHead("# set up\ncd D:/x && npm ci\nnpm run build\n\nnpm test");
  assert.equal(c.head, "cd D:/x && npm ci");
  assert.equal(c.more, 2);
  assert.equal(c.cut, true);
  assert.equal(commandHead("x".repeat(200)).head.length, 80);
});

test("temporary work folders are told apart from project folders", () => {
  assert.equal(isTempFolder("C:\\Users\\a\\AppData\\Local\\Temp\\claude\\x"), true);
  assert.equal(isTempFolder("/tmp/build-1"), true);
  assert.equal(isTempFolder("/private/var/folders/ab/T/x"), true);
  assert.equal(isTempFolder("D:\\Projects\\Temperature"), false);
  assert.equal(isTempFolder("/home/me/src/app"), false);
});
