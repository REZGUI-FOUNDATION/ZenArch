import { test } from "node:test";
import assert from "node:assert/strict";
import { desiredFold, placeTwin } from "../src/core/places.ts";
import type { Device } from "../src/core/devices.ts";

const lamp = (value: boolean, at: string, room?: string): Device => ({
  id: "fake-home/lamp", plugin: "fake-home", name: "Lamp", kind: "light", capabilities: [{ name: "turn_on", inverse: "turn_off" }],
  attributes: { on: { value, at } }, firstSeen: "2026-12-01T00:00:00.000Z", lastSignal: at, state: "live", ...(room !== undefined ? { room } : {}),
});
const cmd = { id: "c1", device: "fake-home/lamp", attribute: "on", value: true, at: "2026-12-15T12:00:00.000Z" };

test("a desired state reached before its deadline is reached; before the deadline it waits; after, it is a gap", () => {
  assert.equal(desiredFold([cmd], [lamp(true, "2026-12-15T12:00:05.000Z")], new Date("2026-12-15T12:00:06Z"))[0]?.state, "reached");
  assert.equal(desiredFold([cmd], [lamp(false, "2026-12-15T11:00:00.000Z")], new Date("2026-12-15T12:00:10Z"))[0]?.state, "waiting");
  const gap = desiredFold([cmd], [lamp(false, "2026-12-15T11:00:00.000Z")], new Date("2026-12-15T12:00:31Z"))[0];
  assert.deepEqual([gap?.state, gap?.actual, gap?.deadline], ["gap", false, "2026-12-15T12:00:30.000Z"]);
});

test("a state older than the command, a late state or an unknown device does not count as reached", () => {
  assert.equal(desiredFold([cmd], [lamp(true, "2026-12-15T11:59:00.000Z")], new Date("2026-12-15T12:01:00Z"))[0]?.state, "gap");
  assert.equal(desiredFold([cmd], [lamp(true, "2026-12-15T12:05:00.000Z")], new Date("2026-12-15T12:06:00Z"))[0]?.state, "gap");
  assert.equal(desiredFold([{ ...cmd, device: "fake-home/none" }], [], new Date("2026-12-15T12:01:00Z"))[0]?.state, "gap");
  assert.equal(desiredFold([{ ...cmd, waitMs: 3_600_000 }], [], new Date("2026-12-15T12:11:00Z"))[0]?.state, "gap", "the wait is at most 10 minutes");
});

test("the twin groups devices by room and lists unplaced ones apart", () => {
  const kitchen = { ...lamp(true, "2026-12-15T12:00:00.000Z", "Kitchen"), id: "fake-home/k", name: "Kitchen lamp" };
  const twin = placeTwin([lamp(false, "2026-12-15T12:00:00.000Z"), kitchen, { ...kitchen, id: "fake-home/a", name: "A lamp", room: "Attic" }]);
  assert.deepEqual(twin.rooms.map((r) => [r.name, r.devices.map((d) => d.name)]), [["Attic", ["A lamp"]], ["Kitchen", ["Kitchen lamp"]]]);
  assert.deepEqual(twin.unplaced.map((d) => d.id), ["fake-home/lamp"]);
});
