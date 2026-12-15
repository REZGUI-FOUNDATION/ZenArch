import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { checkProfile, type Profile } from "../src/core/profile.ts";
import { applyLines, profileDiff, type ProfileState, restore } from "../src/core/profile-diff.ts";
import { DEFAULT_QUIET } from "../src/core/quiet-hours.ts";

const profile = (over: Record<string, unknown>): Profile => {
  const r = checkProfile(JSON.stringify({ v: 1, id: "solo-coder", name: "Solo developer", summary: "One person.", ...over }));
  if (!r.ok) throw new Error(r.errors.join("; "));
  return r.profile;
};
const state: ProfileState = {
  level: "ops",
  tabsOff: ["tasks"],
  autonomy: [{ kind: "read", decision: "allow" }, { kind: "edit-project-files", project: "site", decision: "deny" }],
  quietHours: { ...DEFAULT_QUIET },
};

describe("profile diff (P8-063)", () => {
  it("shows one line per change, and nothing that is already so", () => {
    const p = profile({
      level: "seat",
      tabs: { off: ["quota"] },
      autonomy: [{ kind: "read", decision: "allow" }, { kind: "edit-project-files", decision: "allow" }],
      attention: { quietHours: { on: true, from: "22:00", to: "07:00", passes: "critical" } },
    });
    const { lines } = profileDiff(state, p);
    assert.deepEqual(lines.map((l) => l.text), [
      "Switch the view to Central Command",
      "Turn on the tasks tab",
      "Turn off the quota tab",
      "Run without asking: edit-project-files",
      "Quiet hours from 22:00 to 07:00; critical alerts still pass",
    ]);
    assert.deepEqual(profileDiff(applyLines(state, lines), p).lines, []);
  });

  it("keeps a project rule apart: the profile changes kind-wide rules only", () => {
    const after = applyLines(state, profileDiff(state, profile({ autonomy: [{ kind: "edit-project-files", decision: "allow" }] })).lines);
    assert.deepEqual(after.autonomy.filter((r) => r.kind === "edit-project-files"), [
      { kind: "edit-project-files", project: "site", decision: "deny" },
      { kind: "edit-project-files", decision: "allow" },
    ]);
  });

  it("undo puts back exactly the earlier values of the parts it changed", () => {
    const p = profile({ level: "hq", autonomy: [{ kind: "run-shell", decision: "deny" }] });
    const { lines, undo } = profileDiff(state, p);
    assert.deepEqual(Object.keys(undo).sort(), ["autonomy", "level", "profile", "tabsOff", "v"]);
    assert.deepEqual(restore(applyLines(state, lines), undo), state);
  });

  it("an empty profile on the same state changes nothing", () => {
    const { lines, undo } = profileDiff({ ...state, tabsOff: [], level: "seat" }, profile({}));
    assert.deepEqual(lines, []);
    assert.deepEqual(undo, { v: 1, profile: "solo-coder" });
  });
});
