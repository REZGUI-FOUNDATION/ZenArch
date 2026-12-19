import assert from "node:assert/strict";
import { test } from "node:test";
import { auditWhat, auditWho } from "../ui/src/lib/audit-words.ts";
import { translate } from "../ui/src/lib/i18n.ts";
import type { Key, Lang } from "../ui/src/lib/i18n.ts";
import { auditAr, auditEn } from "../ui/src/lib/i18n-audit.ts";

const tr = (lang: Lang) => (key: Key, vars?: Record<string, string | number>) => translate(lang, key, vars);

test("audit actions read as a plain sentence in both languages (P6-163)", () => {
  assert.equal(auditWhat("chat.claude.reply", tr("en")), "Claude answered in the chat");
  assert.equal(auditWhat("chat.claude.reply", tr("ar")), "ردّ Claude في المحادثة");
  assert.equal(auditWhat("claude.run", tr("en")), "Claude ran a piece of work");
  assert.equal(auditWhat("decision.answer", tr("ar")), "أُجيب على طلب إذن");
});

test("an action with no sentence reads as its area, and refused when it was", () => {
  assert.equal(auditWhat("plan.recipe.save", tr("en")), "Plans");
  assert.equal(auditWhat("phone.refused", tr("en")), "Phone (refused)");
  assert.equal(auditWhat("connection.pair.refused", tr("ar")), "الاتصالات (مرفوض)");
  assert.equal(auditWhat("moon.walk", tr("en")), "Other change");
  assert.doesNotMatch(auditWhat("moon.walk", tr("ar")), /moon/);
});

test("board, human and human:board are all the person at the screen", () => {
  for (const a of ["board", "human", "human:board"]) assert.equal(auditWho(a, tr("en")), "You");
  assert.equal(auditWho("board", tr("ar")), "أنت");
  assert.equal(auditWho("automation:repair", tr("en")), "ZenArch, on its own");
  assert.equal(auditWho("agent:cli", tr("en")), "An agent");
  assert.equal(auditWho("someone-else", tr("en")), "someone-else");
});

test("every audit word has an Arabic one", () => {
  assert.deepEqual(Object.keys(auditAr).sort(), Object.keys(auditEn).sort());
  assert.deepEqual(Object.entries(auditAr).filter(([, v]) => v.trim() === "").map(([k]) => k), []);
});
