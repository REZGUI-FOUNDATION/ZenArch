import assert from "node:assert/strict";
import { test } from "node:test";

import { classifyAction, hasCardNumber } from "../src/sensors/computer-levels.mjs";
import { deviceLevel } from "../src/sensors/device-levels.mjs";

test("a verb named like an Object property is an unknown action, not a crash (#786)", () => {
  for (const verb of ["constructor", "toString", "__proto__", "hasOwnProperty", "valueOf"]) {
    const got = classifyAction({ verb, url: "https://example.org/" });
    assert.deepEqual([got.level, got.kind, got.why], ["L2", "call-mcp-tool", "an action the table does not know"], verb);
  }
});

test("a card number inside a longer run of digit groups is found (#791)", () => {
  assert.equal(hasCardNumber("4111 1111 1111 1111 5"), true);
  assert.equal(hasCardNumber("9 4111-1111-1111-1111"), true);
  assert.equal(hasCardNumber("ref 12 4111 1111 1111 1111 77"), true);
  assert.equal(hasCardNumber("4111 1111 1111 1112"), false, "a Luhn-invalid number is still not a card");
  assert.equal(hasCardNumber("4111 1111 1111 1112 5"), false);
  assert.equal(hasCardNumber("41111111111111125"), false, "a plain digit run is checked whole, as before");
});

test("camelCase and PascalCase capability names are split into words (#792)", () => {
  for (const name of ["disableAlarm", "BypassSafety", "setOverride", "armSystem", "silenceSiren"]) {
    assert.equal(deviceLevel({ kind: "other" }, { name }).level, "L4", name);
  }
  for (const name of ["turnOn", "setTarget", "warmUp", "harmonize"]) {
    assert.equal(deviceLevel({ kind: "other" }, { name }).level, "L3", name);
  }
});
