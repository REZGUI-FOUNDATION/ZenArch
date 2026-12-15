// Milestone M4-A (task P4-014): a plugin in its own process may write where its manifest says, and
// nowhere else. Goes through the real host, child shim and Node permission flags.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { z } from "zod";

import { defineEvent, EventBus } from "../src/core/events.ts";
import { parseManifest } from "../src/core/manifest.ts";
import { IsolatedPlugin } from "../src/core/plugin-host.ts";

const result = defineEvent("demo.result", z.object({ file: z.string(), outcome: z.string() }));
const PLUGIN = `import { writeFileSync } from "node:fs";
export default { async activate(ctx) {
  for (const file of ctx.options.files) {
    let outcome = "written";
    try { writeFileSync(file, "x"); } catch (error) { outcome = error.code ?? "error"; }
    await ctx.emit({ name: "demo.result" }, { file, outcome });
  }
} };`;

describe("plugin isolation milestone (P4-014)", () => {
  it("refuses an undeclared write and allows the declared ones", async () => {
    const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), "zen-iso-")));
    const pluginDir = path.join(root, "plugin");
    const dataDir = path.join(root, "data");
    const outside = path.join(root, "outside");
    for (const dir of [pluginDir, path.join(dataDir, "cache"), outside]) mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(pluginDir, "index.mjs"), PLUGIN);
    const manifest = parseManifest({ name: "demo", version: "1.0.0", kind: "automation", permissions: { fs: ["write:cache"] } });
    const bus = new EventBus();
    const seen = new Map<string, string>();
    bus.on(result, (r) => void seen.set(r.file, r.outcome));
    const files = { data: path.join(dataDir, "state.json"), cache: path.join(dataDir, "cache", "c.txt"), undeclared: path.join(outside, "x.txt"), plugin: path.join(pluginDir, "index.mjs") };
    const plugin = new IsolatedPlugin({ manifest, pluginDir, entry: files.plugin, dataDir, bus, events: [result] as never, userHome: root });
    await plugin.start({ files: Object.values(files) });
    for (let i = 0; i < 300 && seen.size < 4; i++) await new Promise((r) => setTimeout(r, 10));
    await plugin.stop();
    assert.equal(seen.get(files.data), "written");
    assert.equal(seen.get(files.cache), "written");
    assert.equal(seen.get(files.undeclared), "ERR_ACCESS_DENIED");
    assert.equal(seen.get(files.plugin), "ERR_ACCESS_DENIED", "a plugin cannot rewrite its own code");
    assert.equal(existsSync(files.undeclared), false);
    assert.notEqual(readFileSync(files.plugin, "utf8"), "x");
  });
});
