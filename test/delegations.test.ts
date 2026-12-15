import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { activeDelegation, endDelegation, isActiveLead, OneLevelError, readDelegations, startDelegation } from "../src/core/delegations.ts";

const tmp = (): string => mkdtempSync(path.join(tmpdir(), "zen-deleg-"));
const human = { kind: "human" as const };

test("a task goes to one lead at a time, and the delegation ends", () => {
  const home = tmp();
  try {
    const d = startDelegation(home, human, { task: "t-00000001", lead: "session:abc-1", via: "launch" }, new Date("2026-12-15T10:00:00Z"));
    assert.deepEqual(d, { task: "t-00000001", lead: "session:abc-1", via: "launch", started: "2026-12-15T10:00:00.000Z" });
    assert.throws(() => startDelegation(home, human, { task: "t-00000001", lead: "session:other", via: "channel" }), /already with a lead/);
    assert.throws(() => startDelegation(home, human, { task: "t-00000002", lead: "../x", via: "channel" }), /session of the register/);
    assert.equal(isActiveLead(home, { kind: "agent", id: "abc-1" }), true);
    endDelegation(home, human, "t-00000001", "report");
    assert.equal(activeDelegation(home, "t-00000001"), undefined);
    assert.equal(isActiveLead(home, { kind: "agent", id: "abc-1" }), false);
    assert.throws(() => endDelegation(home, human, "t-00000001", "cancel"), /not with a lead/);
    assert.equal(startDelegation(home, human, { task: "t-00000001", lead: "session:abc-2", via: "channel" }).lead, "session:abc-2", "a task can go to a new lead after the end");
    assert.equal(readDelegations(home).length, 2);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("one level: a running lead cannot delegate again, and nothing is written", () => {
  const home = tmp();
  try {
    startDelegation(home, human, { task: "t-00000001", lead: "session:lead-1", via: "launch" });
    const before = readFileSync(path.join(home, "control", "delegations.jsonl"), "utf8");
    assert.throws(() => startDelegation(home, { kind: "agent", id: "lead-1" }, { task: "t-00000002", lead: "session:helper", via: "channel" }), OneLevelError);
    assert.equal(readFileSync(path.join(home, "control", "delegations.jsonl"), "utf8"), before);
    assert.equal(startDelegation(home, { kind: "agent", id: "not-a-lead" }, { task: "t-00000003", lead: "session:x", via: "channel" }).task, "t-00000003", "an agent that leads nothing is not refused here (the policy engine decides)");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
