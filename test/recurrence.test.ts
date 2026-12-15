import assert from "node:assert/strict";
import { test } from "node:test";
import { localToUtc, nextRun, parseRecurrence } from "../src/core/recurrence.ts";

const iso = (d: Date): string => d.toISOString();

test("rules are checked; weekly days are sorted", () => {
  assert.deepEqual(parseRecurrence({ every: "day", at: "09:30" }), { every: "day", at: "09:30" });
  assert.deepEqual(parseRecurrence({ every: "week", at: "08:00", days: [5, 1] }), { every: "week", at: "08:00", days: [1, 5] });
  assert.deepEqual(parseRecurrence({ every: "month", at: "23:59", day: 28 }), { every: "month", at: "23:59", day: 28 });
  const bad: unknown[] = [
    null, [], { every: "hour", at: "09:00" }, { every: "day", at: "24:00" }, { every: "day", at: "9:00" },
    { every: "week", at: "08:00" }, { every: "week", at: "08:00", days: [7] }, { every: "week", at: "08:00", days: [1, 1] },
    { every: "month", at: "08:00", day: 29 }, { every: "month", at: "08:00", day: 0 }, { every: "day", at: "08:00", day: 3 },
    { every: "day", at: "08:00", days: [1] }, { every: "day", at: "08:00", cron: "* * * * *" },
  ];
  for (const v of bad) assert.ok("error" in parseRecurrence(v), JSON.stringify(v));
});

test("daily, weekly and monthly rules in UTC", () => {
  const z = "UTC";
  assert.equal(iso(nextRun({ every: "day", at: "09:00" }, new Date("2026-12-15T08:59:00Z"), z)), "2026-12-15T09:00:00.000Z");
  assert.equal(iso(nextRun({ every: "day", at: "09:00" }, new Date("2026-12-15T09:00:00Z"), z)), "2026-12-16T09:00:00.000Z", "strictly after");
  // 15/12/2026 is a Tuesday (2); the next Monday (1) is the 21st.
  assert.equal(iso(nextRun({ every: "week", at: "07:00", days: [1] }, new Date("2026-12-15T12:00:00Z"), z)), "2026-12-21T07:00:00.000Z");
  assert.equal(iso(nextRun({ every: "week", at: "07:00", days: [2, 4] }, new Date("2026-12-15T12:00:00Z"), z)), "2026-12-17T07:00:00.000Z");
  assert.equal(iso(nextRun({ every: "month", at: "06:00", day: 1 }, new Date("2026-12-15T12:00:00Z"), z)), "2027-01-01T06:00:00.000Z", "over the year end");
  assert.equal(iso(nextRun({ every: "month", at: "06:00", day: 28 }, new Date("2028-02-28T07:00:00Z"), z)), "2028-03-28T06:00:00.000Z", "leap February");
});

test("local time zones: the run follows the wall clock across a daylight-saving change", () => {
  const ny = "America/New_York";
  // 8 March 2026: clocks go from 02:00 to 03:00 in New York. 09:00 stays 09:00 local: 14:00Z before, 13:00Z after.
  assert.equal(iso(nextRun({ every: "day", at: "09:00" }, new Date("2026-03-07T15:00:00Z"), ny)), "2026-03-08T13:00:00.000Z");
  assert.equal(iso(nextRun({ every: "day", at: "09:00" }, new Date("2026-03-06T15:00:00Z"), ny)), "2026-03-07T14:00:00.000Z");
  // 02:30 does not exist on 8 March: it runs at 03:30 local (07:30Z).
  assert.equal(iso(new Date(localToUtc(2026, 3, 8, 2, 30, ny))), "2026-03-08T07:30:00.000Z");
  // 1 November 2026: 01:30 happens twice; the first one (EDT, 05:30Z) is used.
  assert.equal(iso(new Date(localToUtc(2026, 11, 1, 1, 30, ny))), "2026-11-01T05:30:00.000Z");
  // A zone with no daylight saving, east of UTC: 08:00 in Algiers is 07:00Z, and the local date decides the day.
  assert.equal(iso(nextRun({ every: "day", at: "08:00" }, new Date("2026-12-15T23:30:00Z"), "Africa/Algiers")), "2026-12-16T07:00:00.000Z");
  assert.equal(iso(nextRun({ every: "day", at: "00:30" }, new Date("2026-12-15T23:10:00Z"), "Africa/Algiers")), "2026-12-15T23:30:00.000Z", "local 00:30 of the 16th is still the 15th in UTC");
});

test("a bad rule or zone throws instead of guessing", () => {
  assert.throws(() => nextRun({ every: "month", at: "06:00", day: 31 }, new Date(), "UTC"), /day, 1 to 28/);
  assert.throws(() => nextRun({ every: "day", at: "06:00" }, new Date(), "Not/AZone"), RangeError);
});
