// Task P6-098, the other parts: each fault is caused, then seen repaired, asked or rolled back. The settings file is
// always one in a temporary folder.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { readAccepted, recordAccepted } from "../src/adapters/claude-code/sensors-accepted.ts";
import { planInstall, planRemove } from "../src/adapters/claude-code/setup.ts";
import { createPaperclipPlugin } from "../src/adapters/paperclip/plugin.ts";
import { halt } from "../src/core/halt.ts";
import { EventIndex } from "../src/core/index-db.ts";
import { Journal } from "../src/core/journal.ts";
import { EventBus } from "../src/core/events.ts";
import { loadPluginDir } from "../src/core/loader.ts";
import { acceptPlugin } from "../src/core/plugin-lock.ts";
import { Registry } from "../src/core/registry.ts";
import { Health } from "../src/core/repair/check.ts";
import { checkContext } from "../src/core/repair/checks.ts";
import { RepairEngine } from "../src/core/repair/engine.ts";
import { foldIncidents } from "../src/core/repair/incident.ts";
import { STEPS } from "../src/core/repair/levels.ts";
import { Pulse, SILENT_AFTER, SLOWEST } from "../src/core/repair/live.ts";
import { saveRepairOutside } from "../src/core/repair/setting.ts";
import { STEP_FUNCTIONS } from "../src/core/repair/steps.ts";
import { applyConnectPlan, buildConnectPlan } from "../src/server/connect-claude.ts";
import { applyUndo, undoView } from "../src/server/connect-claude-undo.ts";
import { saveConnectState } from "../src/core/claude-connect-state.ts";

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const HUMAN = { kind: "human" } as const;
const MINE = { model: "x", hooks: { Stop: [{ hooks: [{ type: "command", command: "my-own-hook" }] }] }, permissions: { allow: ["Read"], deny: ["Bash(rm *)"] } };

function setup() {
  const base = realpathSync.native(mkdtempSync(path.join(tmpdir(), "zenarch-parts-")));
  dirs.push(base);
  const home = path.join(base, "home");
  mkdirSync(home);
  const settingsFile = path.join(base, "settings.json");
  const ctx = checkContext(home, { settingsFile, freeBytes: async () => 1e12 });
  const engine = new RepairEngine(ctx, new Health(ctx), { confirmMs: 0 });
  const read = () => JSON.parse(readFileSync(settingsFile, "utf8")) as Record<string, unknown>;
  const write = (v: unknown) => writeFileSync(settingsFile, JSON.stringify(v));
  const results = () => foldIncidents(new Journal(home).readAll().records).map((i) => `${i.part} ${i.remedy} ${i.result}`);
  const state = (part: string) => engine.state().find((p) => p.part === part);
  return { base, home, settingsFile, ctx, engine, read, write, results, state };
}

describe("the sensor entries (P6-098)", () => {
  /** Installed and accepted, then taken out by something that is not the human's setup. */
  const removed = () => {
    const t = setup();
    recordAccepted(t.home, t.ctx.sensors);
    t.write(MINE);
    return t;
  };

  it("asks by default; after the yes only ZenArch's hooks are added, the rest of the file is the same, with a backup", async () => {
    const t = removed();
    await t.engine.round(["sensors"]);
    assert.deepEqual(t.read(), MINE, "nothing is written before the yes");
    assert.deepEqual(t.state("sensors")?.waits, { remedy: "sensors-put-back", cause: "entries-removed", level: 3, origin: "core" });
    await t.engine.answer("sensors", "sensors-put-back", true, HUMAN);
    assert.equal(t.state("sensors")?.state, "ok");
    const now = t.read();
    assert.deepEqual(planRemove(now).next, MINE);
    assert.deepEqual(Object.keys(now).sort(), ["hooks", "model", "permissions"], "no status line and no permission is added");
    assert.deepEqual(now["permissions"], MINE.permissions);
    const backups = readdirSync(t.base).filter((n) => n.includes(".zenarch-backup-"));
    assert.equal(backups.length, 1);
    assert.deepEqual(JSON.parse(readFileSync(path.join(t.base, backups[0]!), "utf8")), MINE);
  });

  it("runs alone with both switches on, only for the entries the human accepted", async () => {
    const t = removed();
    saveRepairOutside(t.home, HUMAN, "godmode");
    await t.engine.round(["sensors"]);
    assert.deepEqual(t.results(), ["sensors sensors-put-back repaired"]);

    const moved = removed();
    saveRepairOutside(moved.home, HUMAN, "godmode");
    recordAccepted(moved.home, { ...moved.ctx.sensors, observe: "/another/src/sensors/observe.mjs" });
    await moved.engine.round(["sensors"]);
    assert.equal(moved.state("sensors")?.waits?.remedy, "sensors-install", "a changed command asks, also in godmode");
    assert.deepEqual(moved.read(), MINE);
    await moved.engine.answer("sensors", "sensors-install", true, HUMAN);
    assert.equal(moved.state("sensors")?.state, "ok");
    assert.equal(readAccepted(moved.home, moved.ctx.sensors), "yes", "the yes is remembered");
  });

  it("the step itself refuses entries that were not accepted", async () => {
    const t = removed();
    recordAccepted(t.home, false);
    assert.throws(() => STEP_FUNCTIONS["sensors.restore"]!({ ...t.ctx, part: "sensors" }), /not the entries/);
    assert.deepEqual(t.read(), MINE);
  });

  it("removed by the human is a choice: no fault and no question, also with an old heartbeat", async () => {
    const t = setup();
    t.write(MINE);
    mkdirSync(path.join(t.home, "sensors"));
    writeFileSync(path.join(t.home, "sensors", "heartbeat.json"), JSON.stringify({ ts: new Date().toISOString(), event: "Stop" }));
    await t.engine.round(["sensors"]);
    assert.equal(t.state("sensors")?.waits?.remedy, "sensors-install", "from an older version, with no record: asks");
    recordAccepted(t.home, false);
    await t.engine.round(["sensors"]);
    assert.deepEqual([t.state("sensors")?.state, t.state("sensors")?.repair], ["ok", "none"]);
  });

  it("an older version's entries, with no record: the cause says this version needs more, not that something removed them", async () => {
    const t = setup();
    const { next } = planInstall(MINE, t.ctx.sensors);
    delete (next["hooks"] as Record<string, unknown>)["SubagentStart"];
    t.write(next);
    await t.engine.round(["sensors"]);
    assert.deepEqual([t.state("sensors")?.waits?.remedy, t.state("sensors")?.waits?.cause], ["sensors-install", "entries-new"]);
  });

  it("never takes the entries of another copy of ZenArch on this PC, also when they were ours and both switches are on", async () => {
    const t = setup();
    const script = path.join(t.base, "other", "src", "sensors", "observe.mjs");
    mkdirSync(path.dirname(script), { recursive: true });
    writeFileSync(script, "");
    recordAccepted(t.home, t.ctx.sensors);
    saveRepairOutside(t.home, HUMAN, "godmode");
    const { next } = planInstall(MINE, { observe: script, statusline: t.ctx.sensors.statusline });
    t.write(next);
    await t.engine.round(["sensors"]);
    assert.deepEqual(t.results(), ["sensors sensors-other-tell told"]);
    assert.equal(t.state("sensors")?.symptom, "sensors-other-copy");
    assert.deepEqual(t.read(), next, "nothing is written");
  });

  it("one entry missing and one that names a script that is gone come back", async () => {
    for (const change of [(h: Record<string, unknown>) => void delete h["PreToolUse"], (h: Record<string, unknown>) => void (h["SessionStart"] = [{ hooks: [{ type: "command", command: 'node "/gone/src/sensors/observe.mjs"' }] }])]) {
      const t = setup();
      recordAccepted(t.home, t.ctx.sensors);
      const { next } = planInstall(MINE, t.ctx.sensors);
      change(next["hooks"] as Record<string, unknown>);
      t.write(next);
      saveRepairOutside(t.home, HUMAN, "godmode");
      await t.engine.round(["sensors"]);
      assert.deepEqual(t.results(), ["sensors sensors-put-back repaired"]);
      assert.ok(JSON.stringify(t.read()).includes("my-own-hook"));
    }
  });

  it("the undo puts the file back byte for byte, and never over someone else's change", async () => {
    const t = removed();
    const before = readFileSync(t.settingsFile);
    const undo = await STEP_FUNCTIONS["sensors.restore"]!({ ...t.ctx, part: "sensors" });
    await undo();
    assert.deepEqual(readFileSync(t.settingsFile), before);
    const again = await STEP_FUNCTIONS["sensors.restore"]!({ ...t.ctx, part: "sensors" });
    t.write({ mine: true });
    assert.throws(() => void again(), /changed since/);
    assert.deepEqual(t.read(), { mine: true });
    rmSync(t.settingsFile);
    const none = await STEP_FUNCTIONS["sensors.restore"]!({ ...t.ctx, part: "sensors" });
    assert.ok(existsSync(t.settingsFile));
    await none();
    assert.equal(existsSync(t.settingsFile), false);
  });

  it("settings that are not JSON are left alone and told; while stopped nothing is written", async () => {
    const t = removed();
    writeFileSync(t.settingsFile, "{ not json");
    await t.engine.round(["sensors"]);
    assert.deepEqual(t.results(), ["sensors settings-tell told"]);
    assert.equal(readFileSync(t.settingsFile, "utf8"), "{ not json");
    const u = removed();
    saveRepairOutside(u.home, HUMAN, "godmode");
    halt(u.home, HUMAN);
    await u.engine.round(["sensors"]);
    assert.deepEqual(u.read(), MINE);
  });

  it("the connect card records the yes, its undo records the removal, and neither keeps a path", () => {
    const t = setup();
    t.write(MINE);
    const options = { file: t.settingsFile, sensors: t.ctx.sensors };
    const plan = buildConnectPlan(options);
    assert.ok(plan.state === "plan");
    applyConnectPlan(plan.planId, options, { audit: () => undefined, record: (s) => saveConnectState(t.home, s), accepted: () => void recordAccepted(t.home, t.ctx.sensors) });
    assert.equal(readAccepted(t.home, t.ctx.sensors), "yes");
    assert.ok(!/[\\/]|node /.test(readFileSync(path.join(t.home, "control", "sensors-accepted.json"), "utf8")));
    const view = undoView(t.home, t.settingsFile);
    assert.ok(view.available);
    applyUndo(t.home, t.settingsFile, view.id, () => undefined);
    assert.equal(readAccepted(t.home, t.ctx.sensors), "no");
  });
});

describe("zenarch setup records what the human accepted (P6-098)", () => {
  it("--yes is a yes, --remove a removal; both homes are temporary, checked before anything is written", () => {
    const t = setup();
    const claude = path.join(t.base, "claude");
    const script = path.join(import.meta.dirname, "..", "src", "cli", "zenarch.ts");
    const run = (...args: string[]) => spawnSync(process.execPath, [script, "setup", ...args], { encoding: "utf8", env: { ...process.env, CLAUDE_CONFIG_DIR: claude, ZENARCH_HOME: t.home } });
    const shown = run();
    assert.ok(shown.stdout.includes(`Claude Code settings: ${path.join(claude, "settings.json")}`), shown.stdout + shown.stderr);
    assert.equal(readAccepted(t.home, t.ctx.sensors), "unknown", "showing the change is not a yes");
    assert.equal(run("--yes").status, 0);
    assert.equal(readAccepted(t.home, t.ctx.sensors), "yes");
    assert.equal(run("--remove", "--yes").status, 0);
    assert.equal(readAccepted(t.home, t.ctx.sensors), "no");
    assert.equal(run("--yes", "--settings", path.join(t.base, "other.json")).status, 0);
    assert.equal(readAccepted(t.home, t.ctx.sensors), "no", "another file is not the one ZenArch watches");
  });
});

describe("plugin, adapter and index (P6-098)", () => {
  /** A real isolated plugin: the first `crashes` starts die, the next ones stay. */
  async function plugin(crashes: number) {
    const t = setup();
    const dir = realpathSync.native(mkdtempSync(path.join(tmpdir(), "zenarch-plug-")));
    dirs.push(dir);
    writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "shaky", license: "MIT", main: "index.mjs", zenarch: { name: "shaky", version: "1.0.0", kind: "automation", permissions: { fs: [], net: [], exec: [], actions: [] } } }));
    writeFileSync(path.join(dir, "index.mjs"), `export default { async activate() { setTimeout(() => process.exit(1), 20); setInterval(() => undefined, 1000); } };`);
    if (crashes === 0) writeFileSync(path.join(dir, "index.mjs"), `export default { async activate() { setInterval(() => undefined, 1000); } };`);
    acceptPlugin(t.home, dir);
    const registry = new Registry(new EventBus());
    let faults = 0;
    t.ctx.live.onFault = () => void faults++;
    registry.register(await loadPluginDir(dir, { lockHome: t.home, isolate: { bus: new EventBus(), events: [], backoffMs: () => 1, stayMs: 1500, live: t.ctx.live } }));
    return { ...t, registry, faults: () => faults };
  }

  it("a plugin that keeps crashing gets one clean start, then is set aside", async () => {
    const t = await plugin(1);
    await t.registry.enable("shaky");
    for (let i = 0; i < 1500 && t.faults() === 0; i++) await new Promise((r) => setTimeout(r, 10));
    assert.equal(t.faults(), 1, "the engine is told once every restart was used");
    await t.engine.round(["plugin"]);
    assert.deepEqual(t.results(), ["plugin:shaky plugin-start rolled-back", "plugin:shaky null set-aside"]);
    assert.deepEqual([t.state("plugin:shaky")?.state, t.state("plugin:shaky")?.repair], ["broken", "set-aside"]);
    await t.registry.disable("shaky");
    await t.engine.round(["plugin"]);
    assert.equal(t.state("plugin:shaky"), undefined, "a plugin the human turned off is not a part any more");
  });

  it("a plugin that crashed for a passing reason comes back", async () => {
    const t = setup();
    let up = false;
    t.ctx.live.add("plugin:demo", { start: async () => void (up = true), finding: () => (up ? { state: "ok", evidence: {} } : { state: "broken", symptom: "plugin-stopped", evidence: {} }) });
    await t.engine.round(["plugin"]);
    assert.deepEqual(t.results(), ["plugin:demo plugin-start repaired"]);
  });

  it("an adapter that went silent is asked again, then the human is told; it comes back by itself", async () => {
    let answers = true;
    const server = createServer((_req, res) => (res.writeHead(answers ? 200 : 500, { "content-type": "application/json" }), res.end("[]")));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const t = setup();
    let faults = 0;
    t.ctx.live.onFault = () => void faults++;
    const registry = new Registry(new EventBus());
    registry.register(createPaperclipPlugin({ home: t.home, baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, pollMs: 3600_000, live: t.ctx.live }));
    try {
      await registry.enable("paperclip");
      const pulse = t.ctx.live.get("adapter:paperclip")!;
      for (let i = 0; i < 200 && pulse.finding().evidence["answeredBefore"] !== true; i++) await new Promise((r) => setTimeout(r, 10));
      answers = false;
      for (let i = 0; i < SILENT_AFTER; i++) await pulse.retry!();
      assert.equal(faults, 1);
      await t.engine.round(["adapter"]);
      assert.deepEqual(t.results(), ["adapter:paperclip adapter-retry rolled-back", "adapter:paperclip adapter-tell told"]);
      answers = true;
      await pulse.retry!();
      await t.engine.round(["adapter"]);
      assert.equal(t.state("adapter:paperclip")?.state, "ok");
    } finally {
      await registry.disable("paperclip");
      server.close();
    }
  });

  it("a silent adapter is asked less often, one that never answered keeps its pace, and an answer ends it", () => {
    const polls = (p: Pulse, ticks: number) => Array.from({ length: ticks }, () => p.wait()).filter((w) => !w).length;
    const never = new Pulse();
    for (let i = 0; i < 20; i++) never.fail();
    assert.equal(polls(never, 12), 12);
    const silent = new Pulse();
    silent.ok();
    for (let i = 0; i < 20; i++) silent.fail();
    assert.equal(polls(silent, 12), 12 / SLOWEST);
    silent.ok();
    assert.equal(polls(silent, 12), 12);
  });

  it("a damaged index is removed and builds again with every event", async () => {
    const t = setup();
    const journal = new Journal(t.home);
    journal.append("a.b", { n: 1 });
    writeFileSync(path.join(t.home, "index.db"), "garbage ".repeat(1000));
    await t.engine.round(["index"]);
    assert.deepEqual(t.results(), ["index index-remove repaired"]);
    const { index } = EventIndex.openAndRebuild(t.home, journal);
    assert.ok(index.count() >= 1);
    index.close();
  });

  it("every step in the level table has a function, and every function a level", () => {
    assert.deepEqual(Object.keys(STEP_FUNCTIONS).sort(), Object.keys(STEPS).sort());
  });
});
