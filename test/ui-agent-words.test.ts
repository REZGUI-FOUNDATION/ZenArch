import assert from "node:assert/strict";
import { test } from "node:test";
import { adapterName, claimLines, nativeWord, roleWord } from "../ui/src/lib/agent-words.ts";
import { translate } from "../ui/src/lib/i18n.ts";
import type { Key, Lang } from "../ui/src/lib/i18n.ts";

const tr = (lang: Lang) => (key: Key, vars?: Record<string, string | number>) => translate(lang, key, vars);

test("roles and an agent company's own status words read in the page language (P6-163)", () => {
  assert.equal(roleWord("ceo", tr("ar")), "المدير التنفيذي");
  assert.equal(roleWord("QA", tr("en")), "Quality checks");
  assert.equal(roleWord("Night shift", tr("ar")), "Night shift", "a role a person wrote is kept");
  assert.equal(roleWord(undefined, tr("en")), "");
  assert.equal(nativeWord("idle", tr("ar")), "خامل");
  assert.equal(nativeWord("pending_approval", tr("en")), "waiting for approval");
  assert.equal(nativeWord("some_new_word", tr("en")), "some_new_word");
});

test("adapter ids: product names stay, ZenArch's own adapter has words", () => {
  assert.equal(adapterName("claude-code", tr("ar")), "Claude Code");
  assert.equal(adapterName("rest-bridge", tr("ar")), "جسر REST");
  assert.equal(adapterName("moon", tr("en")), "moon");
});

test("plan steps and the company's own done count are told apart from proof (PR #816)", () => {
  assert.deepEqual(claimLines({ planSteps: 0, orchestratorDone: 0 }, tr("en"), "en"), []);
  assert.deepEqual(claimLines(undefined, tr("en"), "en"), []);
  const lines = claimLines({ planSteps: 2, orchestratorDone: 3 }, tr("en"), "en");
  assert.equal(lines.length, 2);
  assert.match(lines[0]!, /plan steps: 2/);
  assert.match(lines[1]!, /not proof\): 3/);
  assert.match(claimLines({ orchestratorDone: 1 }, tr("ar"), "ar")[0]!, /لا دليل/);
});
