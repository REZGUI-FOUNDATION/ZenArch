// Task P4-015 (board 15/12/2026, Q1): a third-party plugin runs in its own process by default;
// a bundled plugin still loads in the core's process.
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { z } from "zod";

import { AuditLog } from "../src/core/audit.ts";
import { defineEvent, EventBus } from "../src/core/events.ts";
import { loadPluginDir } from "../src/core/loader.ts";
import { acceptPlugin } from "../src/core/plugin-lock.ts";
import { Registry } from "../src/core/registry.ts";

const hello = defineEvent("demo.hello", z.object({ pid: z.number() }));
const CODE = `export default { async activate(ctx) { globalThis.zenIsoPid = process.pid; if (ctx.options.emit) await ctx.emit({ name: "demo.hello" }, { pid: process.pid }); } };`;

function plugin(extra: Record<string, unknown> = {}) {
  const home = realpathSync.native(mkdtempSync(path.join(tmpdir(), "zen-isol-h-")));
  const dir = realpathSync.native(mkdtempSync(path.join(tmpdir(), "zen-isol-p-")));
  writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "iso-demo", license: "MIT", main: "index.mjs", zenarch: { name: "iso-demo", version: "1.0.0", kind: "automation", ...extra } }));
  writeFileSync(path.join(dir, "index.mjs"), CODE);
  return { home, dir };
}

describe("third-party plugins run isolated by default (P4-015)", () => {
  it("runs an accepted third-party plugin in another process, and stops it on disable", async () => {
    const { home, dir } = plugin();
    acceptPlugin(home, dir);
    const bus = new EventBus();
    const pids: number[] = [];
    bus.on(hello, (e) => void pids.push(e.pid));
    const registry = new Registry(bus);
    registry.register(await loadPluginDir(dir, { lockHome: home, isolate: { bus, events: [hello] as never } }));
    await registry.enable("iso-demo", { emit: true });
    for (let i = 0; i < 300 && pids.length === 0; i++) await new Promise((r) => setTimeout(r, 10));
    assert.equal(pids.length, 1);
    assert.notEqual(pids[0], process.pid, "the plugin code ran outside the core's process");
    await registry.disable("iso-demo");
    assert.throws(() => process.kill(pids[0]!, 0), "the child is gone after disable");
    assert.equal((globalThis as { zenIsoPid?: number }).zenIsoPid, undefined, "nothing ran in the core");
    assert.deepEqual(new AuditLog(home).verify(), { ok: true, count: 2 }, "accept and plugin.isolated.start");
  });

  it("refuses a third-party plugin without the bus, and one that needs services", async () => {
    const a = plugin();
    acceptPlugin(a.home, a.dir);
    await assert.rejects(loadPluginDir(a.dir, { lockHome: a.home }), /runs isolated/);
    const b = plugin({ requires: ["clock"] });
    acceptPlugin(b.home, b.dir);
    await assert.rejects(loadPluginDir(b.dir, { lockHome: b.home, isolate: { bus: new EventBus(), events: [] } }), /cannot provide or require/);
  });

  it("a bundled plugin (no lockHome) still runs in the core's process", async () => {
    const { dir } = plugin();
    const registry = new Registry(new EventBus());
    registry.register(await loadPluginDir(dir));
    await registry.enable("iso-demo");
    assert.equal((globalThis as { zenIsoPid?: number }).zenIsoPid, process.pid);
  });
});
