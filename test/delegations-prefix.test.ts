import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { isActiveLead, OneLevelError, readDelegations, startDelegation } from "../src/core/delegations.ts";

test("a running lead whose id carries `session:` cannot delegate again (#789)", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-deleg-prefix-"));
  try {
    startDelegation(home, { kind: "human" }, { task: "t-00000001", lead: "session:abc", via: "launch" });
    assert.equal(isActiveLead(home, { kind: "agent", id: "session:abc" }), true);
    assert.equal(isActiveLead(home, { kind: "agent", id: "abc" }), true);
    assert.equal(isActiveLead(home, { kind: "agent", id: "session:other" }), false);
    assert.throws(() => startDelegation(home, { kind: "agent", id: "session:abc" }, { task: "t-00000002", lead: "session:helper", via: "channel" }), OneLevelError);
    assert.equal(readDelegations(home).length, 1);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
