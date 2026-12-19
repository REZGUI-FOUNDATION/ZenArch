import assert from "node:assert/strict";
import { test } from "node:test";
import { translate } from "../ui/src/lib/i18n.ts";
import { planCopies } from "../ui/src/lib/plan-copies.ts";

test("a second waiting plan with the same goal is marked as a copy, the oldest stays the original (P6-163)", () => {
  const plans = [
    { id: "p3", goal: "Build  the blog", state: "proposed" },
    { id: "p2", goal: "build the blog", state: "proposed" },
    { id: "p1", goal: "Build the blog", state: "done" },
    { id: "p0", goal: "Other", state: "proposed" },
  ];
  assert.deepEqual([...planCopies(plans)], ["p3"]);
  assert.equal(planCopies([]).size, 0);
});

test("the step check reads as who checks it", () => {
  assert.equal(translate("en", "plan.checkedBy", { how: translate("en", "plan.checkBy.file") }), "Checked by: a file is produced");
  assert.equal(translate("ar", "plan.who.any"), "يختاره ZenArch");
});

test("Daily Review: two sessions of one project get a number each, others stay plain", async () => {
  const { sameNameMarks } = await import("../ui/src/lib/review.ts");
  const m = sameNameMarks([{ session: "a", project: "Claudemaxxing" }, { session: "b", project: "Claudemaxxing" }, { session: "a", project: "Claudemaxxing" }, { session: "c", project: "blog" }, { session: "d" }]);
  assert.deepEqual([...m], [["a", 1], ["b", 2]]);
  assert.equal(translate("ar", "review.sameName", { n: 2 }), "الجلسة 2");
});
