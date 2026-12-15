import { test } from "node:test";
import assert from "node:assert/strict";
import { CALENDAR_LABEL, eventsOn, parseIcs } from "../src/core/ics.ts";

const TZ = "Europe/Paris";
const cal = (...events: string[]) => ["BEGIN:VCALENDAR", ...events.map((e) => `BEGIN:VEVENT\r\n${e}\r\nEND:VEVENT`), "END:VCALENDAR"].join("\r\n");
const on = (text: string, day: string) => eventsOn(parseIcs(text, TZ).events, day, TZ);

test("UTC, TZID, floating and all-day times", () => {
  const text = cal(
    "DTSTART:20261215T080000Z\r\nDTEND:20261215T090000Z\r\nSUMMARY:utc",
    "DTSTART;TZID=America/New_York:20261215T090000\r\nDTEND;TZID=America/New_York:20261215T100000\r\nSUMMARY:ny",
    "DTSTART:20261215T120000\r\nSUMMARY:floating",
    "DTSTART;VALUE=DATE:20261215\r\nSUMMARY:all day",
  );
  const day = on(text, "2026-12-15");
  assert.deepEqual(day.map((o) => [o.summary, o.start]), [
    ["all day", "2026-12-14T23:00:00.000Z"],
    ["utc", "2026-12-15T08:00:00.000Z"],
    ["floating", "2026-12-15T11:00:00.000Z"],
    ["ny", "2026-12-15T14:00:00.000Z"],
  ]);
  assert.equal(day[0]!.allDay, true);
  assert.equal(day[0]!.end, "2026-12-15T23:00:00.000Z");
  assert.deepEqual(CALENDAR_LABEL, { level: "S2", reason: "calendar entry" });
});

test("an unknown TZID is read as local time and marked", () => {
  const [o] = on(cal("DTSTART;TZID=Romance Standard Time:20261215T100000\r\nSUMMARY:x"), "2026-12-15");
  assert.equal(o!.start, "2026-12-15T09:00:00.000Z");
  assert.equal(o!.tzNotRead, true);
});

test("folded lines and escaped text; nested alarms ignored", () => {
  const text = cal("DTSTART:20261215T080000Z\r\nSUMMARY:a long\r\n  title\\, with comma\r\nLOCATION:Room\\n2\r\nBEGIN:VALARM\r\nSUMMARY:alarm\r\nEND:VALARM");
  const [o] = on(text, "2026-12-15");
  assert.equal(o!.summary, "a long title, with comma");
  assert.equal(o!.location, "Room\n2");
});

test("daily, weekly and monthly repeats with COUNT, UNTIL and INTERVAL", () => {
  const daily = cal("DTSTART:20261201T080000Z\r\nRRULE:FREQ=DAILY;COUNT=14\r\nSUMMARY:d");
  assert.equal(on(daily, "2026-12-14").length, 1);
  assert.equal(on(daily, "2026-12-15").length, 0);
  const weekly = cal("DTSTART;TZID=Europe/Paris:20261201T090000\r\nRRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,SU;UNTIL=20261231T000000Z\r\nSUMMARY:w");
  assert.equal(on(weekly, "2026-12-06").length, 1);
  assert.equal(on(weekly, "2026-12-08").length, 0);
  assert.equal(on(weekly, "2026-12-15").length, 1);
  assert.equal(on(weekly, "2026-12-29").length, 1);
  const monthly = cal("DTSTART;VALUE=DATE:20260131\r\nRRULE:FREQ=MONTHLY;BYMONTHDAY=31\r\nSUMMARY:m");
  assert.equal(on(monthly, "2026-02-28").length, 0);
  assert.equal(on(monthly, "2026-03-31").length, 1);
});

test("a rule it cannot read shows the first time only, marked", () => {
  const text = cal("DTSTART:20261215T080000Z\r\nRRULE:FREQ=YEARLY;BYMONTH=12\r\nSUMMARY:y");
  const [o] = on(text, "2026-12-15");
  assert.equal(o!.repeatNotRead, true);
  assert.equal(on(text, "2027-12-15").length, 0);
});

test("a broken event is skipped and counted, never fatal", () => {
  const { events, skipped } = parseIcs(cal("SUMMARY:no start", "DTSTART:2026-12-15\r\nSUMMARY:bad date", "DTSTART:20261215T080000Z\r\nSUMMARY:ok"), TZ);
  assert.equal(events.length, 1);
  assert.equal(skipped, 2);
  assert.deepEqual(parseIcs("not a calendar", TZ), { events: [], skipped: 0 });
});
