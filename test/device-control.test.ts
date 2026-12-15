import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { changeDeviceActions, mayAct, readDeviceActions } from "../src/core/device-control.ts";

const human = { kind: "human" as const };
const now = new Date("2026-12-15T12:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 24 * 3_600_000).toISOString();

test("every kind starts off; the human turns one on and off, each change audited", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-devctl-"));
  try {
    assert.deepEqual(readDeviceActions(home), []);
    const audits: unknown[] = [];
    assert.equal(changeDeviceActions(home, human, { op: "on", kind: "light" }, (e) => audits.push(e)), true);
    assert.equal(changeDeviceActions(home, human, { op: "on", kind: "light" }), false, "already on");
    assert.deepEqual(readDeviceActions(home), ["light"]);
    assert.equal(changeDeviceActions(home, human, { op: "off", kind: "light" }, (e) => audits.push(e)), true);
    assert.deepEqual(readDeviceActions(home), []);
    assert.deepEqual(audits, [{ action: "device.change", target: "light", detail: { op: "on" } }, { action: "device.change", target: "light", detail: { op: "off" } }]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("an agent cannot turn actions on, and safety kinds, vehicles and machines never turn on", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-devctl-"));
  try {
    assert.throws(() => changeDeviceActions(home, { kind: "agent", id: "s1" }, { op: "on", kind: "light" }), /only the human/);
    for (const kind of ["smoke", "alarm", "vehicle", "machine"]) assert.throws(() => changeDeviceActions(home, human, { op: "on", kind }), /never controlled/);
    assert.throws(() => changeDeviceActions(home, human, { op: "on", kind: "toaster" }), /device kind/);
    assert.deepEqual(readDeviceActions(home), []);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("observed for 6 days is refused, at 7 days it may ask; off, stale or unplaced is refused", () => {
  const lamp = { kind: "light" as const, room: "living room", state: "live" as const };
  assert.deepEqual(mayAct({ ...lamp, firstSeen: daysAgo(6) }, ["light"], now), { ok: false, reason: "observing: 1 days left" });
  assert.deepEqual(mayAct({ ...lamp, firstSeen: daysAgo(7) }, ["light"], now), { ok: true });
  assert.match((mayAct({ ...lamp, firstSeen: daysAgo(8) }, [], now) as { reason: string }).reason, /off/);
  assert.match((mayAct({ ...lamp, state: "stale", firstSeen: daysAgo(8) }, ["light"], now) as { reason: string }).reason, /stale/);
  assert.match((mayAct({ kind: "light", state: "live", firstSeen: daysAgo(8) }, ["light"], now) as { reason: string }).reason, /room/);
  assert.match((mayAct({ kind: "smoke", room: "hall", state: "live", firstSeen: daysAgo(30) }, ["smoke"], now) as { reason: string }).reason, /never/);
});
