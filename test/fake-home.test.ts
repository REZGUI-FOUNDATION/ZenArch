// Task P9-073: the fake home plugin runs isolated through the real plugin host and reports six devices with seven
// days of states. It has no `net` and no `exec`; the fold gives one live row per device.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { z } from "zod";
import { foldDevices } from "../src/core/devices.ts";
import { defineEvent, EventBus } from "../src/core/events.ts";
import { parseManifest } from "../src/core/manifest.ts";
import { IsolatedPlugin } from "../src/core/plugin-host.ts";

const pluginDir = path.join(import.meta.dirname, "fixtures", "plugins", "fake-home");
const any = z.object({}).passthrough();
const seen = defineEvent("device.seen", any);
const state = defineEvent("device.state", any);
const done = defineEvent("device.done", any);

test("the fake home reports six devices and seven days of states, isolated, with no net and no exec", async () => {
  const pkg = JSON.parse(readFileSync(path.join(pluginDir, "package.json"), "utf8")) as { zenarch: unknown };
  const manifest = parseManifest(pkg.zenarch);
  assert.equal(manifest.kind, "adapter-device");
  assert.deepEqual([manifest.permissions?.net ?? [], manifest.permissions?.exec ?? []], [[], []]);
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), "zen-fakehome-")));
  mkdirSync(path.join(root, "data"));
  const bus = new EventBus();
  const records: { ts: string; type: string; data: unknown }[] = [];
  let finished = false;
  const keep = (type: string) => (data: Record<string, unknown>) => void records.push({ ts: String(data["at"]), type, data });
  bus.on(seen, keep("device.seen"));
  bus.on(state, keep("device.state"));
  bus.on(done, () => void (finished = true));
  const plugin = new IsolatedPlugin({ manifest, pluginDir, entry: path.join(pluginDir, "index.mjs"), dataDir: path.join(root, "data"), bus, events: [seen, state, done] as never, userHome: root });
  try {
    await plugin.start({ end: "2026-12-15T00:00:00.000Z" });
    for (let i = 0; i < 1000 && !finished; i++) await new Promise((r) => setTimeout(r, 10));
  } finally {
    await plugin.stop();
    rmSync(root, { recursive: true, force: true });
  }
  assert.ok(finished, "the plugin finished its week");
  assert.equal(records.length, 6 + 169 * 6);
  const { devices, dropped } = foldDevices(records, new Date("2026-12-15T00:05:00Z"));
  assert.equal(dropped, 0);
  assert.deepEqual(devices.map((d) => [d.id, d.kind, d.state]).sort(), [
    ["fake-home/car", "vehicle", "live"], ["fake-home/door", "door", "live"], ["fake-home/lamp", "light", "live"],
    ["fake-home/meter", "meter", "live"], ["fake-home/smoke", "smoke", "live"], ["fake-home/thermostat", "thermostat", "live"],
  ]);
  assert.ok(devices.every((d) => d.firstSeen === "2026-12-08T00:00:00.000Z"), "seven days observed");
  assert.equal(devices.find((d) => d.id === "fake-home/meter")?.attributes["energy"]?.value, 70.56);
});
