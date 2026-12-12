import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { z } from "zod";

import { mergeLayers } from "../src/core/config.ts";
import { defineEvent, EventBus } from "../src/core/events.ts";
import { applyConfig, loadPluginDir } from "../src/core/loader.ts";
import { type Plugin, PluginError, Registry } from "../src/core/registry.ts";

const Ping = defineEvent("test.ping", z.object({ n: z.number() }));
const Action = defineEvent("action.run", z.object({ tool: z.string() }));

function setup() {
  const bus = new EventBus();
  return { bus, registry: new Registry(bus) };
}

const state = (bus: EventBus, registry: Registry) => ({ bus: bus.snapshot(), ...registry.snapshot() });

/** A plugin that uses every kind of registration. */
function fullPlugin(log: string[]): Plugin {
  return {
    manifest: { name: "full", version: "1.0.0", kind: "automation", provides: ["clock"] },
    activate(ctx) {
      ctx.on(Ping, () => void log.push("on"));
      ctx.modify(Ping, (p) => ({ n: p.n + 100 }));
      ctx.guard(Action, () => "deny");
      ctx.provide("clock", { now: () => 0 });
      ctx.onDispose(() => void log.push("disposed"));
    },
  };
}

describe("exit test: disabling a plugin returns the system exactly to its prior state", () => {
  test("state before enable equals state after disable, and behaviour is restored", async () => {
    const { bus, registry } = setup();
    bus.on(Ping, () => {}); // a core listener that must survive
    const log: string[] = [];
    registry.register(fullPlugin(log));
    const before = state(bus, registry);
    const pingBefore = await bus.waterfall(Ping, { n: 1 });

    await registry.enable("full");
    assert.notDeepEqual(state(bus, registry), before);
    assert.deepEqual(await bus.waterfall(Ping, { n: 1 }), { n: 101 });
    assert.equal(await bus.bail(Action, { tool: "ls" }), "deny");

    await registry.disable("full");
    assert.deepEqual(state(bus, registry), before);
    assert.deepEqual(await bus.waterfall(Ping, { n: 1 }), pingBefore);
    assert.equal(await bus.bail(Action, { tool: "ls" }), undefined);
    assert.deepEqual(log, ["disposed"]);
  });

  test("enable, disable, enable again works and cleans again", async () => {
    const { bus, registry } = setup();
    registry.register(fullPlugin([]));
    const before = state(bus, registry);
    for (let i = 0; i < 3; i++) {
      await registry.enable("full");
      await registry.disable("full");
    }
    assert.deepEqual(state(bus, registry), before);
  });

  test("unregister removes the plugin and everything it added", async () => {
    const { bus, registry } = setup();
    const before = state(bus, registry);
    registry.register(fullPlugin([]));
    await registry.enable("full");
    await registry.unregister("full");
    assert.deepEqual(state(bus, registry), before);
  });

  test("a failing activate() is rolled back", async () => {
    const { bus, registry } = setup();
    registry.register({
      manifest: { name: "broken", version: "1.0.0", kind: "ui", provides: ["x"] },
      async activate(ctx) {
        ctx.on(Ping, () => {});
        ctx.provide("x", 1);
        throw new Error("half way");
      },
    });
    const before = state(bus, registry);
    await assert.rejects(registry.enable("broken"), /half way/);
    assert.deepEqual(state(bus, registry), before);
  });

  test("a failing cleanup step does not stop the others", async () => {
    const { bus, registry } = setup();
    registry.register({
      manifest: { name: "messy", version: "1.0.0", kind: "ui" },
      activate(ctx) {
        ctx.on(Ping, () => {});
        ctx.onDispose(() => {
          throw new Error("cleanup broke");
        });
      },
    });
    const before = state(bus, registry);
    await registry.enable("messy");
    await assert.rejects(registry.disable("messy"), /cleanup broke/);
    assert.deepEqual(state(bus, registry), before);
  });
});

describe("services and the declared contract", () => {
  const provider: Plugin = {
    manifest: { name: "provider", version: "1.0.0", kind: "adapter-harness", provides: ["sessions"] },
    activate: (ctx) => void ctx.provide("sessions", ["s1"]),
  };
  const consumer = (seen: unknown[]): Plugin => ({
    manifest: { name: "consumer", version: "1.0.0", kind: "ui", requires: ["sessions"] },
    activate: (ctx) => void seen.push(ctx.inject("sessions")),
  });

  test("a required service is injected; its provider cannot be disabled while used", async () => {
    const { registry } = setup();
    const seen: unknown[] = [];
    registry.register(provider);
    registry.register(consumer(seen));
    await assert.rejects(registry.enable("consumer"), /missing services: sessions/);
    await registry.enable("provider");
    await registry.enable("consumer");
    assert.deepEqual(seen, [["s1"]]);
    await assert.rejects(registry.disable("provider"), /still needed by: consumer/);
    await registry.disable("consumer");
    await registry.disable("provider");
  });

  test("undeclared provide or inject is refused", async () => {
    const { registry } = setup();
    registry.register({
      manifest: { name: "sneaky", version: "1.0.0", kind: "ui" },
      activate: (ctx) => void ctx.provide("sessions", 1),
    });
    await assert.rejects(registry.enable("sneaky"), /did not declare service "sessions" in provides/);
    registry.register({
      manifest: { name: "nosy", version: "1.0.0", kind: "ui" },
      activate: (ctx) => void ctx.inject("sessions"),
    });
    await assert.rejects(registry.enable("nosy"), /did not declare service "sessions" in requires/);
  });

  test("two plugins cannot offer the same service", async () => {
    const { registry } = setup();
    registry.register(provider);
    registry.register({ ...provider, manifest: { ...(provider.manifest as object), name: "provider-2" } });
    await registry.enable("provider");
    await assert.rejects(registry.enable("provider-2"), /already offered/);
  });

  test("a context kept after disable can no longer register", async () => {
    const { registry } = setup();
    let kept: Parameters<Plugin["activate"]>[0] | undefined;
    registry.register({ manifest: { name: "keeper", version: "1.0.0", kind: "ui" }, activate: (ctx) => void (kept = ctx) });
    await registry.enable("keeper");
    await registry.disable("keeper");
    assert.throws(() => kept?.on(Ping, () => {}), PluginError);
  });

  test("duplicate names, bad manifests and unknown plugins are refused", async () => {
    const { registry } = setup();
    registry.register(provider);
    assert.throws(() => registry.register(provider), /already registered/);
    assert.throws(() => registry.register({ manifest: { name: "x" }, activate: () => {} }), /invalid plugin manifest/);
    await assert.rejects(registry.enable("ghost"), /not registered/);
  });
});

describe("loader", () => {
  let dir = "";
  before(() => {
    dir = realpathSync.native(mkdtempSync(path.join(tmpdir(), "zenarch-plugins-")));
    const write = (name: string, pkg: object, code: string) => {
      mkdirSync(path.join(dir, name));
      writeFileSync(path.join(dir, name, "package.json"), JSON.stringify(pkg));
      writeFileSync(path.join(dir, name, "index.mjs"), code);
    };
    write(
      "hello",
      { name: "hello", main: "index.mjs", zenarch: { name: "hello", version: "0.1.0", kind: "ui" } },
      "export default { activate(ctx) { ctx.onDispose(() => {}); globalThis.helloOptions = ctx.options; } };",
    );
    write("escape", { main: "../hello/index.mjs", zenarch: { name: "escape", version: "0.1.0", kind: "ui" } }, "");
    write("nofn", { main: "index.mjs", zenarch: { name: "nofn", version: "0.1.0", kind: "ui" } }, "export default {};");
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  test("loads a folder and applies the layered config", async () => {
    const { bus, registry } = setup();
    registry.register(await loadPluginDir(path.join(dir, "hello")));
    const before = state(bus, registry);
    const on = mergeLayers({ base: { plugins: { hello: { options: { a: 1 } } } } });
    await applyConfig(registry, on, ["hello"]);
    assert.equal(registry.state("hello"), "enabled");
    assert.deepEqual((globalThis as Record<string, unknown>)["helloOptions"], { a: 1 });
    const off = mergeLayers({ base: on, runtime: { plugins: { hello: { enabled: false } } } });
    await applyConfig(registry, off, ["hello"]);
    assert.deepEqual(state(bus, registry), before);
  });

  test("refuses an entry outside the folder and a module without activate()", async () => {
    await assert.rejects(loadPluginDir(path.join(dir, "escape")), /leaves|outside|root/i);
    await assert.rejects(loadPluginDir(path.join(dir, "nofn")), /has no activate/);
    await assert.rejects(loadPluginDir(path.join(dir, "missing")), /cannot read/);
  });
});
