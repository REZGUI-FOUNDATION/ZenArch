import { test } from "node:test";
import assert from "node:assert/strict";
import { deviceLevel } from "../src/sensors/device-levels.mjs";

test("ordinary actions within the device's limits are L3", () => {
  for (const [kind, name] of [["light", "turn_on"], ["thermostat", "set_target"], ["door", "open"], ["lock", "unlock"], ["plug", "turn_off"]] as const) {
    assert.equal(deviceLevel({ kind }, { name }).level, "L3", `${kind} ${name}`);
  }
  assert.equal(deviceLevel({ kind: "light" }, { name: "turn_on" }).kind, "device-action");
});

test("safety kinds, vehicles and machines are L4 whatever the action", () => {
  for (const kind of ["alarm", "smoke", "gas", "water-leak", "interlock", "limit", "vehicle", "machine"]) {
    assert.equal(deviceLevel({ kind }, { name: "turn_on" }).level, "L4", kind);
  }
});

test("disabling, bypassing, overriding, arming or silencing is L4 on any device", () => {
  for (const name of ["disable_schedule", "bypass", "override_limit", "arm_away", "disarm", "silence", "self_test"]) {
    assert.equal(deviceLevel({ kind: "switch" }, { name }).level, "L4", name);
  }
  assert.equal(deviceLevel({ kind: "light" }, { name: "charm" }).level, "L3", "a word inside another word does not match");
});

test("a plugin can raise to L4 and never lower; an unnamed action is refused", () => {
  assert.equal(deviceLevel({ kind: "plug" }, { name: "turn_on", safety: true }).level, "L4");
  assert.equal(deviceLevel({ kind: "smoke" }, { name: "turn_on", safety: false }).level, "L4");
  assert.equal(deviceLevel({ kind: "light" }, { name: "" }).level, "L4");
  assert.equal(deviceLevel(undefined, undefined).level, "L4");
});
