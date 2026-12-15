// TEMPLATE: the four tests every adapter keeps. Rename "example" and point them at your fixture.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { EventBus } from "../../src/core/events.ts";
import { Journal } from "../../src/core/journal.ts";
import { Registry } from "../../src/core/registry.ts";
import { ExampleClient } from "./client.ts";
import { toSnapshot } from "./normalize.ts";
import { createExamplePlugin } from "./plugin.ts";

const fixture = JSON.parse(readFileSync(new URL("./fixture.json", import.meta.url), "utf8"));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(check: () => boolean, ms = 5000): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end && !check()) await sleep(25);
  return check();
}

describe("adapter template: example", () => {
  it("1. normalizer: maps states and copies only allow-listed fields", () => {
    const snap = toSnapshot("example", fixture);
    assert.deepEqual(snap.agents.map((a) => [a.name, a.state, a.ended]), [["Planner", "working", false], ["Builder", "stuck", false], ["Reviewer", "idle", false], ["Old", "idle", true]]);
    assert.equal(snap.agents[1]!.error, "tests failed");
    assert.equal(JSON.stringify(snap).includes("must-never-be-copied"), false);
  });

  it("2. client: loopback http only", () => {
    assert.throws(() => new ExampleClient("http://192.168.1.10:3999"), /loopback/);
    assert.throws(() => new ExampleClient("https://127.0.0.1:3999"), /loopback/);
  });

  it("3 and 4. plugin: journals on change only, then an outage once and the recovery; GET only", async () => {
    const state = { fail: false, body: fixture };
    const methods: string[] = [];
    const tool = createServer((req, res) => {
      methods.push(req.method ?? "");
      res.writeHead(state.fail ? 500 : 200, { "content-type": "application/json" });
      res.end(JSON.stringify(state.body));
    });
    await new Promise<void>((r) => tool.listen(0, "127.0.0.1", r));
    const home = mkdtempSync(path.join(tmpdir(), "zen-template-"));
    const registry = new Registry(new EventBus());
    registry.register(createExamplePlugin({ home, baseUrl: `http://127.0.0.1:${(tool.address() as AddressInfo).port}`, pollMs: 1000 }));
    const types = () => new Journal(home).readAll().records.map((r) => r.type);
    try {
      await registry.enable("example");
      assert.ok(await until(() => types().length === 1));
      await sleep(1100);
      assert.deepEqual(types(), ["orchestrator.agents"]);
      state.fail = true;
      assert.ok(await until(() => types().includes("orchestrator.unreachable")));
      state.fail = false;
      assert.ok(await until(() => types().includes("orchestrator.reachable")));
      assert.equal(types().filter((t) => t === "orchestrator.agents").length, 1, "same snapshot after the outage: no new record");
    } finally {
      await registry.disable("example");
      tool.close();
    }
    assert.ok(methods.every((m) => m === "GET"));
  });
});
