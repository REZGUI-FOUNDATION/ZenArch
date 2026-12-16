// Milestone M5-A (task P5-023): a second orchestrator's agents show next to Paperclip's, journaled only on
// change, with an outage and its recovery.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { createOpenClawPlugin } from "../src/adapters/openclaw/plugin.ts";
import { foldAgents } from "../src/core/agents.ts";
import { EventBus } from "../src/core/events.ts";
import { Journal } from "../src/core/journal.ts";
import { Registry } from "../src/core/registry.ts";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/openclaw/sessions-2026-12-15.json", import.meta.url), "utf8")) as Record<string, unknown>;

describe("OpenClaw adapter plugin (P5-023, milestone M5-A)", () => {
  it("journals on change only, then an outage once, then the recovery", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-oc-plugin-"));
    const state = { fail: false, payload: structuredClone(fixture["sessions.list"]) as { sessions: Record<string, unknown>[] } };
    const urls: string[] = [];
    const read = async (url: string) => {
      urls.push(url);
      if (state.fail) throw new Error("cannot reach the gateway");
      return state.payload;
    };
    // Two more reads: the first one sees the change, and the second starts only after the first was journaled.
    const tick = async () => {
      const wanted = urls.length + 2;
      for (const end = Date.now() + 30_000; urls.length < wanted; await new Promise((r) => setTimeout(r, 20))) assert.ok(Date.now() < end, "the plugin stopped polling");
    };
    const registry = new Registry(new EventBus());
    registry.register(createOpenClawPlugin({ home, read, pollMs: 1000 }));
    await registry.enable("openclaw");
    await tick();
    state.payload.sessions[0]!["hasActiveRun"] = true;
    await tick();
    state.fail = true;
    await tick();
    state.fail = false;
    await tick();
    await registry.disable("openclaw");
    const records = new Journal(home).readAll().records.filter((r) => r.source === "openclaw");
    assert.deepEqual(records.map((r) => r.type), ["orchestrator.agents", "orchestrator.agents", "orchestrator.unreachable", "orchestrator.reachable"]);
    const [company] = foldAgents(records);
    assert.equal(company?.companyName, "OpenClaw");
    assert.deepEqual(company?.agents.map((a) => [a.name, a.state]), [["fixture-a", "working"]]);
    assert.ok(urls.every((u) => u === "ws://127.0.0.1:18789/"));
  });

  it("refuses a gateway address off this PC", async () => {
    const registry = new Registry(new EventBus());
    registry.register(createOpenClawPlugin({ home: mkdtempSync(path.join(tmpdir(), "zen-oc-plugin-")), url: "ws://192.168.1.9:18789", read: async () => ({}) }));
    await assert.rejects(registry.enable("openclaw"), /loopback only/);
  });
});
