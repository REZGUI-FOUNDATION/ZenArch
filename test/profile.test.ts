import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { checkProfile, PROFILE_TABS, VIEW_LEVELS } from "../src/core/profile.ts";
import { TABS } from "../ui/src/lib/prefs.ts";

const base = { v: 1, id: "solo-coder", name: "Solo developer", summary: "One person, a few coding agents." };
const check = (over: Record<string, unknown>) => checkProfile(JSON.stringify({ ...base, ...over }));
const errors = (over: Record<string, unknown>): string => {
  const r = check(over);
  return r.ok ? "" : r.errors.join("\n");
};

describe("profile check (P8-062)", () => {
  it("reads a good profile and fills the defaults", () => {
    const r = check({ tabs: { off: ["quota"] }, autonomy: [{ kind: "edit-project-files", decision: "allow" }, { kind: "publish", decision: "deny" }] });
    assert.ok(r.ok);
    assert.equal(r.profile.level, "seat");
    assert.deepEqual(r.profile.plugins, []);
    assert.deepEqual(r.profile.attention, { quietHours: null });
  });

  it("never lowers a floor and never allows spending or a security change", () => {
    assert.match(errors({ autonomy: [{ kind: "change-autonomy", decision: "allow" }] }), /change-autonomy may not go below "ask"/);
    assert.match(errors({ autonomy: [{ kind: "publish", decision: "allow" }] }), /publish may not go below/);
    assert.match(errors({ autonomy: [{ kind: "spend", decision: "allow" }] }), /never allows spend/);
    assert.match(errors({ autonomy: [{ kind: "read", decision: "allow" }, { kind: "read", decision: "deny" }] }), /listed twice/);
    assert.equal(check({ autonomy: [{ kind: "spend", decision: "deny" }] }).ok, true);
  });

  it("has no field for deny lists, hooks, keys, gateways or godmode", () => {
    for (const extra of [{ deny: [] }, { hooks: {} }, { gateway: "http://127.0.0.1:4000" }, { godmode: true }]) {
      assert.match(errors(extra), /Unrecognized key/i, JSON.stringify(extra));
    }
    assert.match(errors({ autonomy: [{ kind: "read", decision: "allow", project: "x" }] }), /Unrecognized key/i);
    assert.match(errors({ advanced: ["godmode"] }), /not a known mode/);
    assert.match(errors({ tabs: { off: ["settings"] } }), /tabs\.off/);
  });

  it("refuses a profile that carries a secret", () => {
    assert.match(errors({ summary: "token ghp_0123456789abcdefghijklmnopqrstuvwxyzAB" }), /carries a secret/);
  });

  it("checks quiet hours: critical always passes", () => {
    assert.equal(check({ attention: { quietHours: { on: true, from: "22:00", to: "07:00", passes: "critical" } } }).ok, true);
    assert.match(errors({ attention: { quietHours: { on: true, from: "22:00", to: "07:00", passes: "info" } } }), /passes is one of/);
  });

  it("knows the page's tabs and levels", () => {
    assert.deepEqual([...PROFILE_TABS, "settings"].sort(), [...TABS].sort());
    assert.deepEqual([...VIEW_LEVELS], ["seat", "ops", "hq"]);
  });
});
