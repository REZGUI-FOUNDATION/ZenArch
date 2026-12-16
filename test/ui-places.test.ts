import assert from "node:assert/strict";
import { test } from "node:test";
import { badge, moreTabs, offeredTabs, placeOf, PLACES, screenOf } from "../ui/src/lib/places.ts";
import { TABS, visibleTabs } from "../ui/src/lib/prefs.ts";

const seat = visibleTabs("seat", []);

test("a phone opens on Needs you, and the four places are always there", () => {
  assert.deepEqual([...PLACES], ["needs", "command", "inbox", "more"]);
  assert.equal(screenOf("", seat, true), "needs");
  assert.equal(screenOf("nonsense", seat, true), "needs");
  for (const p of PLACES) assert.equal(screenOf(p, [], true), p, "even with its tab turned off");
  assert.equal(screenOf("sessions", seat, true), "sessions");
  assert.equal(screenOf("tasks", seat, true), "needs", "a tab this level does not show");
});

test("a wide screen keeps its tabs: the inbox is under Needs you, and there is no More", () => {
  assert.equal(screenOf("", seat, false), "command");
  assert.equal(screenOf("needs", seat, false), "needs");
  assert.equal(screenOf("inbox", seat, false), "needs");
  assert.equal(screenOf("inbox", visibleTabs("seat", ["needs"]), false), "command");
  assert.equal(screenOf("more", seat, false), "command");
  for (const phone of [true, false]) assert.equal(screenOf("captures", seat, phone), "captures", "the list of kept things (P6-111)");
});

test("every other tab is under More, so nothing is lost on a phone", () => {
  assert.deepEqual(moreTabs([...TABS]), ["sessions", "agents", "tasks", "quota", "security", "settings"]);
  assert.equal(placeOf("sessions"), "more");
  assert.equal(placeOf("captures"), "more", "so the phone's header shows the way back");
  assert.equal(placeOf("inbox"), "inbox");
  assert.deepEqual(offeredTabs([...TABS], false), [...TABS]);
  assert.deepEqual(moreTabs(offeredTabs([...TABS], true)), ["sessions", "agents", "quota", "settings"], "a paired phone has no route for tasks and the audit log");
  assert.deepEqual([badge(3), badge(99), badge(100)], ["3", "99", "99+"]);
});
