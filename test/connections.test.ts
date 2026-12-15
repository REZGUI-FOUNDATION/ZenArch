// Task P5-011: connections of bridged tools in the control state.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { addConnection, connectionForToken, ConnectionRefused, listConnections, revokeConnection } from "../src/core/connections.ts";

const human = { kind: "human" as const };
const audit = (home: string): string => readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");

describe("connections (P5-011)", () => {
  it("adds for the human, finds by token, revokes, and stores only the token hash", () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-conn-"));
    const { connection, token } = addConnection(home, human, { name: "deploy bot", kind: "bot" });
    assert.equal(token.length, 64);
    assert.deepEqual(listConnections(home), [connection]);
    assert.equal("tokenHash" in connection, false);
    assert.equal(readFileSync(path.join(home, "control", "connections.json"), "utf8").includes(token), false);
    assert.deepEqual(connectionForToken(home, token), connection);
    assert.equal(connectionForToken(home, "0".repeat(64)), undefined);
    assert.equal(connectionForToken(home, "short"), undefined);
    const revoked = revokeConnection(home, human, connection.id);
    assert.ok(revoked.revoked);
    assert.equal(connectionForToken(home, token), undefined, "a revoked token is refused");
    assert.deepEqual(revokeConnection(home, human, connection.id), revoked, "twice is a no-op");
    assert.throws(() => revokeConnection(home, human, "nope"), /unknown connection/);
    assert.equal(new AuditLog(home).verify().ok, true);
    assert.equal((audit(home).match(/connection\.(add|revoke)"/g) ?? []).length, 2);
  });

  it("refuses an agent, an automation or a device, and audits the refusal", () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-conn-"));
    for (const kind of ["agent", "automation", "device"] as const) {
      assert.throws(() => addConnection(home, { kind, id: "x" }, { name: "n", kind: "bot" }), ConnectionRefused);
    }
    const { connection } = addConnection(home, human, { name: "n", kind: "tool" });
    assert.throws(() => revokeConnection(home, { kind: "agent" }, connection.id), ConnectionRefused);
    assert.equal((audit(home).match(/connection\.refused/g) ?? []).length, 4);
    assert.deepEqual(listConnections(home).map((c) => c.name), ["n"], "nothing written by a refused add");
  });

  it("refuses a bad name or kind", () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-conn-"));
    assert.throws(() => addConnection(home, human, { name: "", kind: "bot" }), /name/);
    assert.throws(() => addConnection(home, human, { name: "x", kind: "robot" }), /kind/);
  });
});
