import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { activeDelegation, checkChild, DelegationRefused, depthOf, endDelegation, isActiveLead, MAX_CHILDREN, MAX_DEPTH, OneLevelError, readDelegations, startDelegation } from "../src/core/delegations.ts";
import type { Delegation } from "../src/core/delegations.ts";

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

// P7-003: child tasks, the level from the parent chain, and refusals that are audited and write nothing.
const lead = (id: string) => ({ kind: "agent" as const, id });
const auditText = (home: string): string => readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");

test("a child task goes down to level 3, and level 4 is refused, audited, and writes nothing", () => {
  const home = tmp();
  try {
    startDelegation(home, human, { task: "t-00000001", lead: "session:l1", via: "launch" });
    const two = startDelegation(home, lead("l1"), { task: "t-00000002", lead: "session:l2", via: "channel", parent: "t-00000001" });
    assert.equal(two.parent, "t-00000001");
    startDelegation(home, lead("l2"), { task: "t-00000003", lead: "session:l3", via: "channel", parent: "t-00000002" });
    const all = readDelegations(home);
    assert.deepEqual(["t-00000001", "t-00000002", "t-00000003", "t-00000009"].map((t) => depthOf(all, t)), [1, 2, 3, 0]);
    assert.equal(MAX_DEPTH, 3);
    const before = readFileSync(path.join(home, "control", "delegations.jsonl"), "utf8");
    assert.throws(() => startDelegation(home, lead("l3"), { task: "t-00000004", lead: "session:l4", via: "channel", parent: "t-00000003" }), (e) => e instanceof DelegationRefused && e.reason === "depth");
    assert.equal(readFileSync(path.join(home, "control", "delegations.jsonl"), "utf8"), before);
    assert.match(auditText(home), /"action":"delegation.refused".*"reason":"depth"/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("only the holder of the parent asks for a child, never for a lead above it or itself", () => {
  const home = tmp();
  try {
    startDelegation(home, human, { task: "t-00000001", lead: "session:l1", via: "launch" });
    startDelegation(home, lead("l1"), { task: "t-00000002", lead: "session:l2", via: "channel", parent: "t-00000001" });
    const refused = (source: { kind: "agent" | "automation"; id?: string }, input: { task: string; lead: string; parent: string }, reason: string) =>
      assert.throws(() => startDelegation(home, source, { ...input, via: "channel" }), (e) => e instanceof DelegationRefused && e.reason === reason);
    refused(lead("other"), { task: "t-00000005", lead: "session:x", parent: "t-00000001" }, "not-a-lead");
    refused({ kind: "automation" }, { task: "t-00000005", lead: "session:x", parent: "t-00000001" }, "not-a-lead");
    refused(lead("l2"), { task: "t-00000005", lead: "session:l1", parent: "t-00000002" }, "cycle");
    refused(lead("l2"), { task: "t-00000005", lead: "session:l2", parent: "t-00000002" }, "cycle");
    assert.throws(() => startDelegation(home, lead("l2"), { task: "t-00000005", lead: "session:x", via: "channel" }), OneLevelError, "no parent: still one level");
    assert.throws(() => startDelegation(home, human, { task: "t-00000005", lead: "session:x", via: "channel", parent: "t-00000005" }), /another task id/);
    endDelegation(home, human, "t-00000002", "parent-ended");
    refused(lead("l2"), { task: "t-00000005", lead: "session:x", parent: "t-00000002" }, "not-a-lead");
    assert.equal(readDelegations(home).length, 2);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("checkChild limits the children of a task (pure)", () => {
  const at = "2026-12-15T10:00:00.000Z";
  const all: Delegation[] = [{ task: "t-00000001", lead: "session:l1", via: "launch", started: at }];
  for (let i = 0; i < MAX_CHILDREN; i++) all.push({ task: `t-1${String(i).padStart(7, "0")}`, lead: "session:c", via: "channel", parent: "t-00000001", started: at, ended: at });
  assert.equal(checkChild(all, { parent: "t-00000001", lead: "session:new", asker: "session:l1" }), "children");
  assert.equal(checkChild(all.slice(0, 2), { parent: "t-00000001", lead: "session:new", asker: "session:l1" }), undefined);
  assert.equal(checkChild(all, { parent: "t-00000077", lead: "session:new" }), "not-a-lead");
});
