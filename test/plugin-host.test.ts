import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { z } from "zod";

import { defineEvent, EventBus } from "../src/core/events.ts";
import { parseManifest } from "../src/core/manifest.ts";
import { childEnv, IsolatedPlugin } from "../src/core/plugin-host.ts";

const ping = defineEvent("demo.ping", z.object({ n: z.number() }));
const pong = defineEvent("demo.pong", z.object({ n: z.number() }));

function host(code: string, problems: string[] = []) {
  const root = mkdtempSync(path.join(tmpdir(), "zen-host-"));
  const pluginDir = path.join(root, "plugin");
  mkdirSync(pluginDir);
  mkdirSync(path.join(root, "data"));
  writeFileSync(path.join(pluginDir, "index.mjs"), code);
  const bus = new EventBus();
  const manifest = parseManifest({ name: "demo", version: "1.0.0", kind: "automation" });
  const exits: [number | null, boolean][] = [];
  const plugin = new IsolatedPlugin({
    manifest, pluginDir, entry: path.join(pluginDir, "index.mjs"), dataDir: path.join(root, "data"), bus, events: [ping, pong] as never, userHome: root,
    onProblem: (p) => problems.push(`${p.kind}: ${p.detail}`),
    onExit: (code, stopped) => exits.push([code, stopped]),
  });
  return { plugin, bus, exits };
}
const waitFor = async (check: () => boolean) => {
  for (let i = 0; i < 300 && !check(); i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(check(), "timed out");
};

describe("isolated plugin host (P4-012)", () => {
  it("relays subscribed events to the child and its emits through the bus", async () => {
    const { plugin, bus, exits } = host(`export default { activate(ctx) { ctx.on({ name: "demo.ping" }, (p) => ctx.emit({ name: "demo.pong" }, { n: p.n * 2 })); } };`);
    const got: number[] = [];
    bus.on(pong, (p) => void got.push(p.n));
    await plugin.start();
    assert.equal(plugin.running, true);
    await bus.emit(ping, { n: 21 });
    await waitFor(() => got.length === 1);
    assert.deepEqual(got, [42]);
    await plugin.stop();
    assert.equal(plugin.running, false);
    assert.deepEqual(exits, [[0, true]]);
    assert.equal(bus.snapshot()["emit:demo.ping"], undefined, "the subscription is removed");
  });

  it("drops unknown events and payloads that fail the schema", async () => {
    const problems: string[] = [];
    const { plugin, bus } = host(`export default { activate(ctx) { ctx.emit({ name: "other.event" }, {}); ctx.emit({ name: "demo.pong" }, { n: "x" }); } };`, problems);
    const got: unknown[] = [];
    bus.on(pong, (p) => void got.push(p));
    await plugin.start();
    await waitFor(() => problems.length === 2);
    assert.match(problems.join("\n"), /dropped: unknown event other\.event/);
    assert.match(problems.join("\n"), /dropped: demo\.pong/);
    assert.deepEqual(got, []);
    await plugin.stop();
  });

  it("kills a child that does not finish its cleanup", async () => {
    const { plugin, exits } = host(`export default { activate(ctx) { ctx.onDispose(() => new Promise(() => {})); } };`);
    await plugin.start();
    await plugin.stop(200);
    assert.equal(plugin.running, false);
    assert.equal(exits[0]?.[1], true);
  });

  it("rejects start when activation fails", async () => {
    const { plugin } = host(`export default {};`);
    await assert.rejects(plugin.start(), /no activate/);
  });

  it("passes only the variables needed to run Node", () => {
    assert.deepEqual(childEnv({ PATH: "/bin", ZENARCH_HOME: "/x", SECRET_TOKEN: "t" }), { PATH: "/bin" });
  });
});
