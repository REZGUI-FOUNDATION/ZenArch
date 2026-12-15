import { test } from "node:test";
import assert from "node:assert/strict";
import { checkSeen, checkState, foldDevices } from "../src/core/devices.ts";
import { parseManifest } from "../src/core/manifest.ts";

const rec = (ts: string, type: string, data: unknown) => ({ ts, type, data });
const lamp = { device: "fake-home/lamp-1", kind: "light", name: "Living room lamp", room: "Living room", capabilities: [{ name: "turn_on", inverse: "turn_off" }, { name: "turn_off", inverse: "turn_on" }] };

test("a device plugin manifest parses; a reserved service is still refused", () => {
  assert.equal(parseManifest({ name: "fake-home", version: "1.0.0", kind: "adapter-device" }).kind, "adapter-device");
  assert.throws(() => parseManifest({ name: "fake-home", version: "1.0.0", kind: "adapter-device", provides: ["policy"] }), /owned by the core/);
});

test("the fold keeps the last state of each attribute, and a device goes stale after 10 minutes", () => {
  const { devices, dropped } = foldDevices([
    rec("2026-12-15T10:00:00.000Z", "device.seen", lamp),
    rec("2026-12-15T10:01:00.000Z", "device.state", { device: "fake-home/lamp-1", attribute: "on", value: false }),
    rec("2026-12-15T10:02:00.000Z", "device.state", { device: "fake-home/lamp-1", attribute: "on", value: true }),
    rec("2026-12-15T10:02:00.000Z", "device.state", { device: "fake-home/lamp-1", attribute: "power", value: 9.5, unit: "W" }),
  ], new Date("2026-12-15T10:05:00Z"));
  assert.equal(dropped, 0);
  const [d] = devices;
  assert.equal(d!.state, "live");
  assert.deepEqual(d!.attributes["on"], { value: true, at: "2026-12-15T10:02:00.000Z" });
  assert.deepEqual(d!.attributes["power"], { value: 9.5, unit: "W", at: "2026-12-15T10:02:00.000Z" });
  assert.equal(d!.room, "Living room");
  const later = foldDevices([rec("2026-12-15T10:00:00.000Z", "device.seen", lamp)], new Date("2026-12-15T10:10:01Z")).devices[0]!;
  assert.equal(later.state, "stale");
  assert.equal(later.reason, "no signal for 10 minutes");
});

test("malformed events, unknown devices and gone devices", () => {
  const { devices, dropped } = foldDevices([
    rec("2026-12-15T10:00:00.000Z", "device.seen", { device: "no-slash", kind: "light" }),
    rec("2026-12-15T10:00:00.000Z", "device.seen", { device: "p/x", kind: "toaster" }),
    rec("2026-12-15T10:00:00.000Z", "device.state", { device: "p/unknown", attribute: "on", value: true }),
    rec("2026-12-15T10:00:00.000Z", "device.seen", { device: "p/meter", kind: "meter" }),
    rec("2026-12-15T10:00:00.000Z", "device.state", { device: "p/meter", attribute: "kwh", value: { nested: 1 } }),
    rec("2026-12-15T10:01:00.000Z", "device.gone", { device: "p/meter", reason: "unplugged" }),
  ], new Date("2026-12-15T10:02:00Z"));
  assert.equal(dropped, 4);
  assert.equal(devices[0]!.state, "gone");
  assert.equal(devices[0]!.reason, "unplugged");
});

test("vehicles and machines are read only: a capability is refused, state is kept", () => {
  assert.deepEqual(checkSeen({ device: "fake-home/car", kind: "vehicle", capabilities: [{ name: "unlock" }] }), { error: "vehicles and machines are read only in this phase" });
  assert.equal("error" in checkSeen({ device: "fake-home/car", kind: "vehicle" }), false);
  assert.deepEqual(checkState({ device: "fake-home/car", attribute: "battery", value: 81, unit: "%" }), { device: "fake-home/car", attribute: "battery", value: 81, unit: "%" });
  assert.equal("error" in checkSeen({ device: "a/b", plugin: "c", kind: "light" }), true, "the id must start with its plugin");
});
