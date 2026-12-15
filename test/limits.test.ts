import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { endDelegation, startDelegation } from "../src/core/delegations.ts";
import { DEFAULT_LEADS, freeSlots, leadSlots, readLeadCap, setLeadCap } from "../src/core/limits.ts";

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
