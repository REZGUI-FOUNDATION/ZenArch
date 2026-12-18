// Task P6-095: the checks of each part of ZenArch. Each fault is caused in a temporary home, then found by its
// symptom. The checks write nothing, one failing check never stops the others, and no path leaves in the evidence.
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { defaultSensorPaths, planInstall } from "../src/adapters/claude-code/setup.ts";
import { AuditLog } from "../src/core/audit.ts";
import { writeDoc } from "../src/core/control.ts";
import { EventIndex } from "../src/core/index-db.ts";
import { Journal } from "../src/core/journal.ts";
import { PluginSupervisor } from "../src/core/plugin-supervisor.ts";
import { AREAS, cleanEvidence, Health, item } from "../src/core/repair/check.ts";
import type { CheckContext, PartState } from "../src/core/repair/check.ts";
import { CHECKS, checkContext } from "../src/core/repair/checks.ts";
import { LiveParts, Pulse } from "../src/core/repair/live.ts";

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const GB = 1024 ** 3;

function setup(over: Partial<CheckContext> = {}) {
  const base = mkdtempSync(path.join(tmpdir(), "zenarch-health-"));
  dirs.push(base);
  const home = path.join(base, "home");
  mkdirSync(home);
  const settingsFile = path.join(base, "settings.json");
  const ctx = checkContext(home, { settingsFile, freeBytes: async () => 50 * GB, ...over });
  const install = (change: (hooks: Record<string, unknown>) => void = () => undefined) => {
    const { next } = planInstall({}, ctx.sensors);
    change(next["hooks"] as Record<string, unknown>);
    writeFileSync(settingsFile, JSON.stringify(next));
  };
  const beat = (at: Date) => {
    mkdirSync(path.join(home, "sensors"), { recursive: true });
    writeFileSync(path.join(home, "sensors", "heartbeat.json"), JSON.stringify({ ts: at.toISOString(), event: "Stop" }));
  };
  return { base, home, settingsFile, ctx, health: new Health(ctx), install, beat };
}
const short = (parts: PartState[]) => parts.filter((p) => p.state !== "ok").map((p) => `${p.part} ${p.state} ${p.symptom}`);
const tree = (dir: string): string[] => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)).map((f) => `${f} ${statSync(f).size} ${readFileSync(f).toString("base64").slice(-40)}`).sort();

describe("health checks (P6-095)", () => {
  it("a new home is sound, and a check writes nothing", async () => {
    const t = setup();
    assert.deepEqual(short(await t.health.run()), []);
    assert.deepEqual(readdirSync(t.home), []);
    new AuditLog(t.home).append({ actor: "human", action: "a.b" });
    writeDoc(t.home, "limits", { v: 1 });
    const journal = new Journal(t.home);
    journal.append("a.b", {});
    EventIndex.openAndRebuild(t.home, journal).index.close();
    t.install();
    const before = tree(t.base);
    const parts = await t.health.run();
    assert.deepEqual(short(parts), []);
    assert.deepEqual(parts.map((p) => p.part), ["disk", "audit", "control", "index", "sensors", "model"]);
    assert.deepEqual(tree(t.base), before);
  });

  it("the disk: low, then full", async () => {
    let free = 0.5 * GB;
    const t = setup({ freeBytes: async () => free });
    assert.deepEqual(short(await t.health.run(["disk"])), ["disk weak disk-low"]);
    free = 0.1 * GB;
    assert.deepEqual(short(await t.health.run(["disk"])), ["disk broken disk-full"]);
    assert.deepEqual(await checkContext(t.home).freeBytes(t.home).then((n) => n > 0), true, "the real reading works here");
  });

  it("the audit log: a torn last line, a changed last line, a clock that went back", async () => {
    const t = setup();
    const log = new AuditLog(t.home);
    log.append({ actor: "human", action: "a.b", detail: { long: "x".repeat(200_000) } });
    const file = path.join(t.home, "audit", readdirSync(path.join(t.home, "audit"))[0]!);
    assert.deepEqual(short(await t.health.run(["audit"])), [], "a last line longer than one read is read whole");
    assert.equal(log.head()?.seq, 1);
    const good = readFileSync(file);
    appendFileSync(file, '{"v":1,"se');
    assert.deepEqual(short(await t.health.run(["audit"])), ["audit broken audit-tail-damaged"]);
    writeFileSync(file, good.toString().replace("human", "robot"));
    assert.deepEqual(short(await t.health.run(["audit"])), ["audit broken audit-tail-damaged"]);
    writeFileSync(file, good);
    const past = new Health({ ...t.ctx, now: () => new Date(Date.now() - 3600_000) });
    assert.deepEqual(short(await past.run(["audit"])), ["audit broken audit-clock-back"]);
    const little = new Health({ ...t.ctx, now: () => new Date(Date.now() - 2000) });
    assert.deepEqual(short(await little.run(["audit"])), [], "two seconds pass by themselves");
  });

  it("control documents: not JSON, or the wrong shape where the policy needs one", async () => {
    const t = setup();
    writeDoc(t.home, "limits", { v: 1 });
    writeFileSync(path.join(t.home, "control", "quiet-hours.json"), '{"v":1,"fr');
    writeFileSync(path.join(t.home, "control", "autonomy.json"), '{"v":1}');
    assert.deepEqual(short(await t.health.run(["control"])).sort(), ["control:autonomy broken document-damaged", "control:quiet-hours broken document-damaged"]);
    rmSync(path.join(t.home, "control", "quiet-hours.json"));
    rmSync(path.join(t.home, "control", "autonomy.json"));
    assert.deepEqual(short(await t.health.run(["control"])), []);
    assert.deepEqual(t.health.current().map((p) => p.part), ["control"], "a part that is sound again is not listed as damaged");
  });

  it("the index: garbage is damage, a missing file is not", async () => {
    const t = setup();
    writeFileSync(path.join(t.home, "index.db"), "garbage ".repeat(1000));
    assert.deepEqual(short(await t.health.run(["index"])), ["index broken index-unreadable"]);
  });

  it("the sensors: never installed, installed, removed, partly removed, moved, silent, unreadable", async () => {
    const t = setup();
    const run = async () => short(await t.health.run(["sensors"]));
    assert.deepEqual(await run(), [], "never installed is a choice");
    t.beat(new Date());
    assert.deepEqual(await run(), ["sensors broken sensors-missing"], "an event once came, and no entry is left");
    t.install();
    assert.deepEqual(await run(), []);
    t.install((hooks) => delete hooks["Stop"]);
    assert.deepEqual(await run(), ["sensors weak sensors-partial"]);
    t.install((hooks) => (hooks["Stop"] = [{ hooks: [{ type: "command", command: 'node "/gone/src/sensors/observe.mjs"' }] }]));
    assert.deepEqual(await run(), ["sensors broken sensors-moved"]);
    t.install();
    t.beat(new Date(Date.now() - 60 * 60_000));
    t.ctx.live.sawAgent(new Date(Date.now() - 55 * 60_000).toISOString());
    assert.deepEqual(await run(), [], "five minutes is nothing");
    t.ctx.live.sawAgent(new Date().toISOString());
    assert.deepEqual(await run(), [], "a line written this moment may come before its hook: not counted yet");
    t.ctx.live.sawAgent(new Date(Date.now() - 5 * 60_000).toISOString());
    assert.deepEqual(await run(), ["sensors weak sensors-silent"], "an agent works and no event arrives");
    writeFileSync(t.settingsFile, "{ not json");
    assert.deepEqual(await run(), ["sensors weak settings-unreadable"]);
  });

  it("an adapter is silent only after it answered once; a plugin is stopped once its restarts are used up", async () => {
    const t = setup();
    const pulse = new Pulse();
    const off = t.ctx.live.add("adapter:demo", pulse);
    for (let i = 0; i < 5; i++) pulse.fail();
    assert.deepEqual(short(await t.health.run(["adapter"])), [], "a tool that is not there is not a fault");
    pulse.ok();
    pulse.fail();
    assert.deepEqual(short(await t.health.run(["adapter"])), ["adapter:demo weak adapter-silent"]);
    pulse.fail();
    pulse.fail();
    assert.deepEqual(short(await t.health.run(["adapter"])), ["adapter:demo broken adapter-silent"]);
    off();
    assert.deepEqual(await t.health.run(["adapter"]), []);

    const exits: ((code: number | null, stopped: boolean) => void)[] = [];
    const supervisor = new PluginSupervisor({ name: "x", maxRestarts: 1, backoffMs: () => 1, create: (onExit) => (exits.push(onExit), { start: async () => undefined, stop: async () => undefined }) });
    await supervisor.enable();
    exits[0]!(1, false);
    assert.equal(supervisor.gaveUp, false, "a restart is waiting");
    await new Promise((r) => setTimeout(r, 30));
    exits[1]!(1, false);
    assert.equal(supervisor.gaveUp, true);
  });

  it("a check that throws or hangs is weak, says no path, and the others still run", async () => {
    const t = setup();
    const health = new Health(t.ctx, {
      ...CHECKS,
      audit: () => {
        throw Object.assign(new Error(`cannot read ${t.home}`), { code: "EACCES" });
      },
      index: () => new Promise(() => undefined),
    }, 50);
    const parts = await health.run();
    assert.deepEqual(short(parts), ["audit weak check-failed", "index weak check-slow"]);
    assert.ok(parts.some((p) => p.part === "sensors"));
    assert.ok(!JSON.stringify(parts).includes(path.basename(t.base)));
  });

  it("keeps when a state began, and only the state", async () => {
    let now = new Date("2026-12-16T10:00:00Z");
    let free = 50 * GB;
    const t = setup({ now: () => now, freeBytes: async () => free });
    const at = async (time: string) => {
      now = new Date(time);
      return (await t.health.run(["disk"]))[0]!;
    };
    await at("2026-12-16T10:00:00Z");
    assert.equal((await at("2026-12-16T10:10:00Z")).since, "2026-12-16T10:00:00.000Z");
    free = 0;
    const p = await at("2026-12-16T10:20:00Z");
    assert.equal(p.since, "2026-12-16T10:20:00.000Z");
    assert.equal(p.checkedAt, p.since);
  });

  it("evidence holds no path, secret or sentence", () => {
    assert.deepEqual(
      cleanEvidence({ a: 1, b: true, c: "2026-12-16.jsonl", d: "C:/x", e: "/etc/x", f: "C:x", g: "ghp_abcdefghijklmnopqrstuvwxyz0123456789", h: "x".repeat(41), i: "line\nline", "bad key": 1 }),
      { a: 1, b: true, c: "2026-12-16.jsonl", d: "removed", e: "removed", f: "removed", g: "removed", h: "removed", i: "removed" },
    );
    assert.equal(item("@Some/Plug.in"), "some-plug-in");
    assert.deepEqual([...AREAS].sort(), Object.keys(CHECKS).sort());
    assert.ok(defaultSensorPaths().observe.endsWith("observe.mjs"));
  });
});
