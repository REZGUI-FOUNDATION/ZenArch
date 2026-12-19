import assert from "node:assert/strict";
import { test } from "node:test";
import { costCell, NO_COST } from "../ui/src/lib/cost-words.ts";
import { translate } from "../ui/src/lib/i18n.ts";
import type { Key } from "../ui/src/lib/i18n.ts";

const t = (key: Key, vars?: Record<string, string | number>) => translate("en", key, vars);
const est = { recorded: true as const, value: 0.004, unit: "USD" as const, kind: "estimate" as const, source: "statusline" };

test("on a subscription a session's cost reads — with the reason, never about $0.00 (P6-163)", () => {
  const c = costCell(est, true, t);
  assert.equal(c.text, NO_COST);
  assert.equal(c.why, t("quota.costWhy"));
});

test("off a subscription the estimate stays, and nothing recorded is — too", () => {
  assert.equal(costCell(est, false, t).text, "about $0.00");
  assert.equal(costCell({ recorded: false, reason: "no status line" }, false, t).text, NO_COST);
  assert.equal(costCell({ recorded: false, reason: "no status line" }, false, t).why, "no status line");
  assert.equal(costCell(undefined, false, t).text, NO_COST);
});
