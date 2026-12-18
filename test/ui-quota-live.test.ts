// The quota as it holds now (board 18/12/2026): a report stays on screen after its windows reset, so the page drops the
// percent of a window whose reset time has passed and says when it reset instead.
import assert from "node:assert/strict";
import { test } from "node:test";
import { translate } from "../ui/src/lib/i18n.ts";
import { liveQuota, resetPast } from "../ui/src/lib/quota-live.ts";

const cell = { recorded: true as const, ts: "2026-12-18T16:04:00.000Z", fiveHourPct: 62, sevenDayPct: 47, fiveHourResetsAt: "2026-12-18T16:10:00.000Z", sevenDayResetsAt: "2026-12-22T09:00:00.000Z" };

test("a window past its reset loses its old percent; the other window and the reset times stay", () => {
  const later = Date.parse("2026-12-18T19:10:00.000Z");
  const q = liveQuota(cell, later);
  assert.ok(q.recorded);
  assert.equal(q.fiveHourPct, undefined);
  assert.equal(q.sevenDayPct, 47);
  assert.equal(q.fiveHourResetsAt, cell.fiveHourResetsAt);
  assert.ok(resetPast(q.fiveHourResetsAt, later) && !resetPast(q.sevenDayResetsAt, later));
  assert.deepEqual(liveQuota(cell, Date.parse("2026-12-18T16:05:00.000Z")), cell, "before the reset nothing changes");
  assert.deepEqual(liveQuota({ recorded: false, why: "x" }, later), { recorded: false, why: "x" });
});

test("the words say when it reset and that no newer reading came, in both languages", () => {
  assert.equal(translate("en", "top.resetPast", { time: "16:10" }), "reset at 16:10; no newer reading yet");
  assert.match(translate("ar", "top.resetPast", { time: "16:10" }), /16:10/);
});
