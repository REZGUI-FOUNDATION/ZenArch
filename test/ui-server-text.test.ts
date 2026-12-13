import assert from "node:assert/strict";
import { test } from "node:test";
import { quotaCell } from "../src/core/sitrep.ts";
import { translate } from "../ui/src/lib/i18n.ts";
import { blockerText, quotaWhy } from "../ui/src/lib/server-text.ts";

const ar = (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) => translate("ar", k, v);
const en = (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) => translate("en", k, v);

test("the real quota sentences are translated, English stays the same", () => {
  for (const cell of [quotaCell(undefined), quotaCell({ ts: "x", rate_limits: {} })]) {
    assert.equal(cell.recorded, false);
    if (cell.recorded) continue;
    assert.equal(quotaWhy(cell.why, en), cell.why);
    assert.notEqual(quotaWhy(cell.why, ar), cell.why);
  }
});

test("blockers: known sentences are translated, unknown text is kept", () => {
  for (const b of ["API error", "API error: rate_limit", "repeated tool failures", "silent for 12 min"]) {
    assert.equal(blockerText(b, en), b);
    assert.notEqual(blockerText(b, ar), b);
  }
  assert.match(blockerText("silent for 12 min", ar), /12/);
  assert.match(blockerText("API error: rate_limit", ar), /rate_limit/);
  assert.equal(blockerText("something else", ar), "something else");
});
