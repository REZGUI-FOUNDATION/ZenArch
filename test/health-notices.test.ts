// P6-142: a part that goes quiet raises its code once; the return to sound clears it; a repair made alone leaves an info line.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { pushable } from "../src/core/push-attention.ts";
import { faultAlerts, FLAP_MS, HealthNotices } from "../src/core/health-notices.ts";
import type { ObservedPart } from "../src/core/health-notices.ts";
import { ProblemLog } from "../src/core/problem-log.ts";
import { DEFAULT_QUIET } from "../src/core/quiet-hours.ts";
import { Health } from "../src/core/repair/check.ts";
import type { Check } from "../src/core/repair/check.ts";
import { checkContext } from "../src/core/repair/checks.ts";
import { RepairEngine } from "../src/core/repair/engine.ts";
import { defaultCount } from "../src/server/push-watch.ts";

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const tempHome = () => {
  const home = mkdtempSync(path.join(tmpdir(), "zenarch-notices-"));
  dirs.push(home);
  return home;
};
const clock = () => {
  let t = Date.parse("2026-12-17T10:00:00.000Z");
  return { now: () => new Date(t), tick: (ms: number) => void (t += ms) };
};
const sound = (part: string): ObservedPart => ({ part, state: "ok" });
const fall = (part: string, symptom: ObservedPart["symptom"], state: "weak" | "broken" = "broken", repair?: string): ObservedPart => ({ part, state, symptom, ...(repair === undefined ? {} : { repair }) });
const codes = (log: ProblemLog) => log.list().map((p) => `${p.code}${p.part === undefined ? "" : `@${p.part}`}x${p.count}`);

describe("a part that goes quiet says so (P6-142)", () => {
  it("each change from sound to not sound reports its code once; the return to sound clears it", () => {
    const c = clock();
    const log = new ProblemLog(tempHome(), { now: c.now, log: () => undefined });
    const n = new HealthNotices(log, c.now);
    n.observe([sound("sensors"), sound("plugin:weather")]);
    assert.deepEqual(codes(log), []);
    n.observe([fall("sensors", "sensors-missing"), sound("plugin:weather")]);
    n.observe([fall("sensors", "sensors-missing"), sound("plugin:weather")]);
    n.observe([fall("sensors", "sensors-missing")]);
    assert.deepEqual(codes(log), ["ZEN-SENS-01@sensorsx1"], "three rounds, one report");
    c.tick(FLAP_MS + 1);
    n.observe([fall("sensors", "sensors-partial", "weak"), fall("plugin:weather", "plugin-stopped", "weak"), fall("adapter:paperclip", "adapter-silent", "broken")]);
    assert.deepEqual(codes(log).sort(), ["ZEN-ADAPT-01@adapter:paperclipx1", "ZEN-PLUG-01@plugin:weatherx1", "ZEN-SENS-02@sensorsx1"], "a new symptom replaces the old code of its part");
    n.observe([sound("sensors"), sound("plugin:weather")]); // the adapter is not listed any more: it is gone, and so is its notice
    assert.deepEqual(codes(log), []);
  });

  it("a part that flaps is listed again but is already seen, so it does not interrupt within 10 minutes", () => {
    const c = clock();
    const log = new ProblemLog(tempHome(), { now: c.now, log: () => undefined });
    const n = new HealthNotices(log, c.now);
    n.observe([fall("index", "index-unreadable")]);
    assert.equal(log.list()[0]!.seen, false);
    c.tick(60_000);
    n.observe([sound("index")]);
    assert.deepEqual(codes(log), []);
    c.tick(60_000);
    n.observe([fall("index", "index-unreadable")]);
    assert.equal(log.list()[0]!.code, "ZEN-INDEX-01", "the page still lists it");
    assert.equal(log.list()[0]!.seen, true, "but it does not interrupt");
    assert.deepEqual(faultAlerts(log.list()), []);
    c.tick(FLAP_MS + 1);
    n.observe([sound("index")]);
    c.tick(FLAP_MS + 1);
    n.observe([fall("index", "index-unreadable")]);
    assert.equal(log.list()[0]!.seen, false, "after 10 quiet minutes a fall is news again");
  });

  it("a repair ZenArch did alone leaves an info line, not an alarm, and closes the fault", () => {
    const c = clock();
    const log = new ProblemLog(tempHome(), { now: c.now, log: () => undefined });
    const n = new HealthNotices(log, c.now);
    n.observe([fall("index", "index-unreadable")]);
    n.repaired("index");
    assert.deepEqual(codes(log), ["ZEN-REPAIR-01@indexx1"]);
    const p = log.list()[0]!;
    assert.equal(p.level, "info");
    assert.deepEqual(faultAlerts(log.list()).map((a) => a.level), ["background"]);
    n.observe([sound("index")]);
    assert.deepEqual(codes(log), ["ZEN-REPAIR-01@indexx1"]);
  });

  it("a part that is set aside also says so, and stops saying so when it is not", () => {
    const c = clock();
    const log = new ProblemLog(tempHome(), { now: c.now, log: () => undefined });
    const n = new HealthNotices(log, c.now);
    n.observe([fall("sensors", "sensors-moved", "broken", "set-aside")]);
    assert.deepEqual(codes(log).sort(), ["ZEN-REPAIR-03@sensorsx1", "ZEN-SENS-03@sensorsx1"]);
    n.observe([fall("sensors", "sensors-moved", "broken", "none")]);
    assert.deepEqual(codes(log), ["ZEN-SENS-03@sensorsx1"]);
  });

  it("a restart does not count an open problem a second time, and a problem that went while it was off is cleared", () => {
    const c = clock();
    const home = tempHome();
    const a = new ProblemLog(home, { now: c.now, log: () => undefined });
    new HealthNotices(a, c.now).observe([fall("sensors", "sensors-missing"), fall("disk", "disk-low", "weak")]);
    const b = new ProblemLog(home, { now: c.now, log: () => undefined });
    const n = new HealthNotices(b, c.now);
    n.observe([fall("sensors", "sensors-missing"), sound("disk")]);
    assert.deepEqual(codes(b), ["ZEN-SENS-01@sensorsx1"]);
  });

  it("works with the real engine: a repair alone leaves info, one that cannot be done leaves its code", async () => {
    const c = clock();
    const home = tempHome();
    const log = new ProblemLog(home, { now: c.now, log: () => undefined });
    const n = new HealthNotices(log, c.now);
    const ctx = checkContext(home, { settingsFile: path.join(home, "none.json"), freeBytes: async () => 1e12 });
    const world = { index: "broken", disk: "low" };
    const none: Check = () => [];
    const index: Check = () => [world.index === "broken" ? { part: "index", state: "broken", symptom: "index-unreadable", evidence: {} } : { part: "index", state: "ok", evidence: {} }];
    const disk: Check = () => [world.disk === "low" ? { part: "disk", state: "weak", symptom: "disk-low", evidence: {} } : { part: "disk", state: "ok", evidence: {} }];
    const health = new Health(ctx, { disk, audit: none, control: none, index, plugin: none, adapter: none, sensors: none });
    const engine = new RepairEngine(ctx, health, { confirmMs: 0, remedies: [{ id: "rm", symptom: "index-unreadable", cause: "damaged", steps: ["index.remove"] }], steps: { "index.remove": () => ((world.index = "ok"), () => undefined) } });
    engine.onRecord = (d) => { if (d.result === "repaired" && d.allowed === "alone") n.repaired(d.part); };
    engine.onRound = () => n.observe(engine.state());
    await engine.round();
    assert.deepEqual(codes(log).sort(), ["ZEN-DISK-01@diskx1", "ZEN-REPAIR-01@indexx1"]);
    world.disk = "ok";
    await engine.round();
    assert.deepEqual(codes(log), ["ZEN-REPAIR-01@indexx1"]);
  });
});

describe("the attention level and the quiet hours decide about interruptions only (P6-142)", () => {
  it("a broken part may push, a weak one never, one that is seen does not; the page lists all of them", () => {
    const c = clock();
    const log = new ProblemLog(tempHome(), { now: c.now, log: () => undefined });
    log.report("ZEN-SENS-01", { part: "sensors" }); // broken
    log.report("ZEN-DISK-01", { part: "disk" }); // weak
    log.report("ZEN-REPAIR-01", { part: "index" }); // info
    log.report("ZEN-INDEX-01", { part: "index" }); // broken
    c.tick(1000);
    log.seen("ZEN-INDEX-01", "index");
    const alerts = faultAlerts(log.list());
    assert.deepEqual(alerts.map((a) => a.level).sort(), ["background", "important", "info"]);
    const now = c.now();
    assert.equal(pushable(alerts, DEFAULT_QUIET, now).length, 1, "only the broken one, with quiet hours off");
    const quiet = { ...DEFAULT_QUIET, on: true, from: "00:00", to: "23:59" };
    assert.equal(pushable(alerts, quiet, now).length, 0, "quiet hours hold the push");
    assert.equal(log.list().length, 4, "but the page still lists every problem");
  });

  it("the push count includes a broken part, and drops it once it is closed", () => {
    const home = tempHome();
    const log = new ProblemLog(home, { log: () => undefined });
    assert.deepEqual(defaultCount(home, new Date()), { count: 0 });
    log.report("ZEN-SENS-01", { part: "sensors" });
    assert.deepEqual(defaultCount(home, new Date()), { count: 1, top: "important" });
    log.clear("ZEN-SENS-01", "sensors");
    assert.deepEqual(defaultCount(home, new Date()), { count: 0 });
  });
});
