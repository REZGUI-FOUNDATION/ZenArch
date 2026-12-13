import assert from "node:assert/strict";
import { test } from "node:test";
import { decideAlert } from "../ui/src/lib/alerts.ts";
import type { AlertInput } from "../ui/src/lib/alerts.ts";

const base: AlertInput = { prev: new Set(["a"]), keys: ["a", "b"], notify: true, sound: true, away: true, lastSoundAt: undefined, now: 100_000 };

test("a new key alerts; the same keys on a refresh do not", () => {
  assert.deepEqual(decideAlert(base), { fresh: ["b"], notify: true, sound: true });
  assert.deepEqual(decideAlert({ ...base, keys: ["a"] }), { fresh: [], notify: false, sound: false });
});

test("one item replaced by another is new even when the count is the same", () => {
  assert.deepEqual(decideAlert({ ...base, keys: ["c"] }).fresh, ["c"]);
});

test("the first report is not new, and nothing alerts before a report", () => {
  assert.equal(decideAlert({ ...base, prev: undefined }).notify, false);
  assert.equal(decideAlert({ ...base, keys: undefined }).sound, false);
});

test("a notification needs the tab away; the sound does not", () => {
  const d = decideAlert({ ...base, away: false });
  assert.equal(d.notify, false);
  assert.equal(d.sound, true);
});

test("each channel needs its own switch on", () => {
  const d = decideAlert({ ...base, notify: false, sound: false });
  assert.deepEqual([d.notify, d.sound], [false, false]);
});

test("the sound plays at most once per 10 seconds", () => {
  assert.equal(decideAlert({ ...base, lastSoundAt: 95_000 }).sound, false);
  assert.equal(decideAlert({ ...base, lastSoundAt: 90_000 }).sound, true);
  assert.equal(decideAlert({ ...base, lastSoundAt: 95_000 }).notify, true);
});
