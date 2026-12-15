import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { endDelegation, startDelegation } from "../src/core/delegations.ts";
import type { Delegation } from "../src/core/delegations.ts";
import { childStart, DEFAULT_LEADS, freeSlots, leadSlots, readLeadCap, setLeadCap } from "../src/core/limits.ts";

const HUMAN = { kind: "human" as const };
const tmp = (): string => mkdtempSync(path.join(tmpdir(), "zen-limits-"));

test("the cap is 1 until the human changes it; only the human may", () => {
  const home = tmp();
  try {
    assert.equal(DEFAULT_LEADS, 1);
    assert.equal(readLeadCap(home), 1);
    assert.throws(() => setLeadCap(home, { kind: "agent", id: "s1" }, 3), /only the human/);
    assert.throws(() => setLeadCap(home, HUMAN, 0), /whole number/);
    assert.throws(() => setLeadCap(home, HUMAN, 2.5), /whole number/);
    assert.deepEqual(setLeadCap(home, HUMAN, 2), { from: 1, to: 2 });
    assert.equal(readLeadCap(home), 2);
    mkdirSync(path.join(home, "control"), { recursive: true });
    writeFileSync(path.join(home, "control", "limits.json"), JSON.stringify({ v: 1, leads: 999 }));
    assert.equal(readLeadCap(home), 1, "an out-of-range value gives the default");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("with a cap of 1, a second lead waits until the first one ends", () => {
  const home = tmp();
  try {
    assert.deepEqual(leadSlots(home), { cap: 1, running: 0, free: 1 });
    startDelegation(home, HUMAN, { task: "t-00000001", lead: "session:a", via: "launch" });
    assert.equal(leadSlots(home).free, 0, "the second task stays queued");
    endDelegation(home, HUMAN, "t-00000001", "report");
    assert.equal(leadSlots(home).free, 1, "it can start now");
    assert.equal(freeSlots(2, 5), 0);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the cap counts the leads of every level; a child that could never start is refused (P7-007)", () => {
  const at = "2026-12-15T10:00:00.000Z";
  const root: Delegation = { task: "t-00000001", lead: "session:l1", via: "launch", started: at };
  const child: Delegation = { task: "t-00000002", lead: "session:l2", via: "channel", parent: "t-00000001", started: at };
  const other: Delegation = { task: "t-00000009", lead: "session:x", via: "launch", started: at };
  assert.equal(childStart([root], 2, "t-00000001"), "start");
  assert.equal(childStart([root], 1, "t-00000001"), "refuse", "the only running lead is the parent itself");
  assert.equal(childStart([root, child], 2, "t-00000002"), "refuse", "both slots are held by the chain above the child");
  assert.equal(childStart([root, other], 2, "t-00000001"), "queue", "another lead may end and free a slot");
  assert.equal(childStart([root, child, other], 3, "t-00000002"), "queue");
  assert.equal(childStart([{ ...root, ended: at }, child], 1, "t-00000002"), "refuse");
  const home = mkdtempSync(path.join(tmpdir(), "zen-limits-"));
  try {
    startDelegation(home, { kind: "human" }, { task: "t-00000001", lead: "session:l1", via: "launch" });
    startDelegation(home, { kind: "agent", id: "l1" }, { task: "t-00000002", lead: "session:l2", via: "channel", parent: "t-00000001" });
    assert.deepEqual(leadSlots(home), { cap: 1, running: 2, free: 0 }, "a child's lead counts against the cap");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
