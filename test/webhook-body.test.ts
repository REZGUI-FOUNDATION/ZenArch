// Task P6-048: the connection kind `webhook`, and the redact-and-label of a webhook body.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { addConnection, CONNECTION_KINDS } from "../src/core/connections.ts";
import { PairingBook } from "../src/core/pairing.ts";
import { keptBody, MAX_KEPT_BYTES } from "../src/core/webhook-body.ts";

const fakeKey = ["sk", "ant", "z".repeat(32)].join("-");

describe("webhook connections (P6-048)", () => {
  it("the human adds a webhook connection; a tool cannot pair as one", () => {
    const home = mkdtempSync(path.join(tmpdir(), "zenarch-hook-"));
    assert.ok(CONNECTION_KINDS.includes("webhook"));
    assert.equal(addConnection(home, { kind: "human" }, { name: "builds", kind: "webhook" }).connection.kind, "webhook");
    assert.throws(() => addConnection(home, { kind: "agent", id: "x" }, { name: "builds", kind: "webhook" }));
    assert.throws(() => new PairingBook(home).request("builds", "webhook"), /known kind/);
  });
});

describe("webhook body (P6-048)", () => {
  it("keeps a plain body as is, labelled S2, with its size", () => {
    const kept = keptBody('{"build":"green","n":3}');
    assert.deepEqual(kept, { body: '{"build":"green","n":3}', size: 23, label: { level: "S2", reason: "webhook body" }, cut: false });
  });

  it("redacts a secret before it is kept and labels the body S3", () => {
    const kept = keptBody(`{"token":"${fakeKey}"}`);
    assert.ok(!kept.body.includes(fakeKey));
    assert.equal(kept.label.level, "S3");
    assert.match(kept.label.reason, /^secret: /);
  });

  it("cuts at 16 KiB without splitting a character", () => {
    const kept = keptBody("é".repeat(MAX_KEPT_BYTES));
    assert.equal(kept.cut, true);
    assert.equal(kept.size, 2 * MAX_KEPT_BYTES);
    assert.equal(Buffer.byteLength(kept.body, "utf8"), MAX_KEPT_BYTES);
    assert.ok(/^é+$/.test(kept.body));
  });
});
