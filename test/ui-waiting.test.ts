// The moving mark (P6-146): when it shows, what it says, and the size it is drawn at.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LATE_MS, LINE_MS, MAX_SIZE, MIN_SIZE, SHOW_MS, markSize, nextChange, waitPhase } from "../ui/src/lib/waiting.ts";
import { waitAr, waitEn } from "../ui/src/lib/i18n-wait.ts";

test("a quick answer never flashes: nothing for the first 300 ms", () => {
  assert.equal(waitPhase(0), "none");
  assert.equal(waitPhase(SHOW_MS - 1), "none");
  assert.equal(waitPhase(-5), "none");
  assert.equal(waitPhase(Number.NaN), "none");
});

test("the mark from 300 ms, the line from 10 s, and it never turns for ever", () => {
  assert.equal(waitPhase(SHOW_MS), "mark");
  assert.equal(waitPhase(LINE_MS - 1), "mark");
  assert.equal(waitPhase(LINE_MS), "line");
  assert.equal(waitPhase(LATE_MS - 1), "line");
  assert.equal(waitPhase(LATE_MS), "late");
});

test("the time until the next phase", () => {
  assert.equal(nextChange("none", 100), SHOW_MS - 100);
  assert.equal(nextChange("mark", SHOW_MS), LINE_MS - SHOW_MS);
  assert.equal(nextChange("line", LINE_MS), LATE_MS - LINE_MS);
  assert.equal(nextChange("late", LATE_MS), undefined);
});

test("sizes are 16 to 96 whole pixels, and a bad value is 24", () => {
  assert.equal(markSize(4), MIN_SIZE);
  assert.equal(markSize(500), MAX_SIZE);
  assert.equal(markSize(20.4), 20);
  assert.equal(markSize(Number.NaN), 24);
  assert.equal(markSize(Infinity), 24);
});

test("every waiting text exists in English and Arabic, and none is empty", () => {
  assert.deepEqual(Object.keys(waitAr).sort(), Object.keys(waitEn).sort());
  for (const v of [...Object.values(waitEn), ...Object.values(waitAr)]) assert.ok(v.trim() !== "");
});
