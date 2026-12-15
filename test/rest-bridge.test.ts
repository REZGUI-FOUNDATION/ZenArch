// Task P5-015: the REST bridge polls a loopback status URL, journals on change, shows an outage once.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { checkTarget, createRestBridgePlugin } from "../src/adapters/rest-bridge/plugin.ts";
import { EventBus } from "../src/core/events.ts";
import { Journal } from "../src/core/journal.ts";
import { Registry } from "../src/core/registry.ts";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(check: () => boolean, ms = 5000): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end && !check()) await sleep(25);
  return check();
}

describe("REST bridge (P5-015)", () => {
  it("refuses remote hosts, https elsewhere, credentials and bad names", () => {
    assert.match(String(checkTarget({ name: "x", url: "http://192.168.1.2/status" })), /only http on this PC/);
    assert.match(String(checkTarget({ name: "x", url: "http://example.com/" })), /only http on this PC/);
    assert.match(String(checkTarget({ name: "x", url: "http://u:p@127.0.0.1/" })), /no user or password/);
    assert.match(String(checkTarget({ name: "../x", url: "http://127.0.0.1/" })), /needs a name/);
    assert.ok(checkTarget({ name: "build bot", url: "http://localhost:8080/status" }) instanceof URL);
  });

  it("journals changes only, one outage record, then recovery; GET only", async () => {
    const state = { body: JSON.stringify({ v: 1, state: "working", message: "step 1" }), status: 200 };
    const methods: string[] = [];
    const tool = createServer((req, res) => {
      methods.push(req.method ?? "");
      res.writeHead(state.status, { "content-type": "application/json" });
      res.end(state.body);
    });
    await new Promise<void>((r) => tool.listen(0, "127.0.0.1", r));
    const url = `http://127.0.0.1:${(tool.address() as AddressInfo).port}/status`;
    const home = mkdtempSync(path.join(tmpdir(), "zen-rest-"));
    const registry = new Registry(new EventBus());
    registry.register(createRestBridgePlugin({ home, targets: [{ name: "builder", url }], pollMs: 1000 }));
    const types = () => new Journal(home).readAll().records.map((r) => r.type);
    try {
      await registry.enable("rest-bridge");
      assert.ok(await until(() => types().length === 1));
      await sleep(1200);
      assert.deepEqual(types(), ["bridge.event"], "no change, no record");
      state.status = 500;
      assert.ok(await until(() => types().includes("bridge.unreachable")));
      await sleep(1200);
      assert.equal(types().filter((t) => t === "bridge.unreachable").length, 1);
      state.status = 200;
      state.body = JSON.stringify({ v: 1, state: "idle" });
      assert.ok(await until(() => types().length === 4));
      assert.deepEqual(types(), ["bridge.event", "bridge.unreachable", "bridge.reachable", "bridge.event"]);
      assert.equal(new Journal(home).readAll().records[0]!.source, "rest:builder");
    } finally {
      await registry.disable("rest-bridge");
      tool.close();
    }
    assert.ok(methods.every((m) => m === "GET"));
  });
});
