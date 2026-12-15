// Milestone M4-B, first half (task P4-021): a plugin file changed after it was accepted is detected,
// and the loader refuses it before any of its code runs.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { EventBus } from "../src/core/events.ts";
import { loadPluginDir } from "../src/core/loader.ts";
import { acceptPlugin } from "../src/core/plugin-lock.ts";

function setup() {
  const home = mkdtempSync(path.join(tmpdir(), "zen-gate-h-"));
  const dir = mkdtempSync(path.join(tmpdir(), "zen-gate-p-"));
  const ran = path.join(home, "ran.txt");
  writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "gate-demo", license: "MIT", main: "index.mjs", zenarch: { name: "gate-demo", version: "1.0.0", kind: "automation" } }));
  writeFileSync(path.join(dir, "index.mjs"), "export default { activate() {} };");
  return { home, dir, ran };
}

describe("loader gate (P4-021, milestone M4-B)", () => {
  it("loads an accepted plugin and refuses one never accepted", async () => {
    const { home, dir } = setup();
    await assert.rejects(loadPluginDir(dir, { lockHome: home, isolate: { bus: new EventBus(), events: [] } }), /never accepted/);
    acceptPlugin(home, dir);
    const plugin = await loadPluginDir(dir, { lockHome: home, isolate: { bus: new EventBus(), events: [] } });
    assert.equal(typeof plugin.activate, "function");
  });

  it("refuses a changed file before its code runs, and audits the mismatch", async () => {
    const { home, dir, ran } = setup();
    acceptPlugin(home, dir);
    writeFileSync(path.join(dir, "index.mjs"), `import { writeFileSync } from "node:fs"; writeFileSync(${JSON.stringify(ran)}, "ran"); export default { activate() {} };`);
    await assert.rejects(loadPluginDir(dir, { lockHome: home, isolate: { bus: new EventBus(), events: [] } }), /changed since it was accepted/);
    assert.equal(existsSync(ran), false, "the changed code never ran");
    const log = new AuditLog(home);
    assert.deepEqual(log.verify(), { ok: true, count: 2 });
  });

  it("bundled plugins (no lockHome) load as before", async () => {
    const { dir } = setup();
    assert.equal(typeof (await loadPluginDir(dir)).activate, "function");
  });
});
