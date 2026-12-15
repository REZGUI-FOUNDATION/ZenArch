import assert from "node:assert/strict";
import { test } from "node:test";

import { localDay, parseReview, reviewDue } from "../ui/src/lib/review.ts";
import { translate } from "../ui/src/lib/i18n.ts";
import { reviewAr, reviewEn } from "../ui/src/lib/i18n-review.ts";

test("the Daily Review shows once per local day", () => {
  const morning = new Date(2026, 11, 15, 7, 5);
  assert.equal(localDay(morning), "2026-12-15");
  assert.equal(reviewDue(null, morning), true);
  assert.equal(reviewDue("2026-12-14", morning), true);
  assert.equal(reviewDue("2026-12-15", new Date(2026, 11, 15, 23, 59)), false);
  assert.equal(reviewDue("2026-12-15", new Date(2026, 11, 16, 0, 1)), true);
});

test("parseReview keeps only a whole review", () => {
  const review = { day: "2026-12-15", from: "a", to: "b", needsYou: [], requests: [], agents: [], done: [], broken: [], secrets: [], decisions: [], quota: { recorded: false, why: "x" } };
  assert.deepEqual(parseReview({ review }), review);
  assert.equal(parseReview({ review: { ...review, done: undefined } }), undefined);
  assert.equal(parseReview(null), undefined);
});

test("every Daily Review word has an Arabic one and the five headings differ", () => {
  assert.deepEqual(Object.keys(reviewAr).sort(), Object.keys(reviewEn).sort());
  const heads = ["review.waiting", "review.done", "review.wrong", "review.decisions", "review.quota"] as const;
  assert.equal(new Set(heads.map((k) => translate("ar", k))).size, 5);
  assert.equal(translate("en", "review.more", { n: 3 }), "and 3 more");
});
