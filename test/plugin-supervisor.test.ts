import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { PluginSupervisor, type Startable } from "../src/core/plugin-supervisor.ts";

// A fake process: start() resolves; crash() calls the exit handler as a dead child would.
function fakes() {
  const made: { crash(): void; stopped: boolean }[] = [];
  const create = (onExit: (code: number | null, stopped: boolean) => void): Startable => {
    const p = { stopped: false, crash: () => onExit(1, false) };
    made.push(p);
    return { start: async () => {}, stop: async () => { p.stopped = true; onExit(0, true); } };
  };
  return { made, create };
}
const tick = () => new Promise((r) => setTimeout(r, 5));

describe("plugin supervisor (P4-013)", () => {
  it("restarts a crashed plugin at most 3 times, then stays crashed, each crash audited", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-sup-"));
    const audit = new AuditLog(home);
    const { made, create } = fakes();
    const waits: number[] = [];
    const sup = new PluginSupervisor({ name: "demo", create, audit, backoffMs: (n) => (waits.push(n), 1) });
    await sup.enable();
    for (let i = 0; i < 4; i++) {
      made.at(-1)!.crash();
      assert.equal(sup.state, "crashed");
      await tick();
    }
    assert.equal(made.length, 4, "first start plus 3 restarts");
    assert.deepEqual(waits, [1, 2, 3]);
    assert.equal(sup.state, "crashed");
    assert.deepEqual(audit.verify(), { ok: true, count: 4 });
    await sup.enable();
    assert.equal(sup.state, "enabled");
    assert.equal(sup.restarts, 0, "the human enabling it again resets the count");
  });

  it("a stop asked for is not a crash, and disable cancels a pending restart", async () => {
    const { made, create } = fakes();
    const sup = new PluginSupervisor({ name: "demo", create, backoffMs: () => 20 });
    await sup.enable();
    await sup.disable();
    assert.equal(sup.state, "disabled");
    assert.equal(made[0]!.stopped, true);
    await sup.enable();
    made.at(-1)!.crash();
    await sup.disable();
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(made.length, 2, "no restart after disable");
    assert.equal(sup.state, "disabled");
  });
});
