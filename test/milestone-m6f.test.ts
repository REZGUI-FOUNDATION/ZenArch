// Milestone M6-F (P6-106): each fault ZenArch knows is planted, and it comes back, asks, or is told, with an incident.
// The list is the core's own: a new symptom or a new remedy without a fault here fails the test. Everything is the real
// check, step and engine in a temporary home. Simulated, because a CI runner must stay sound: the free space of the disk
// (a number), the clock (an entry from the future), and the silence of a tool (its answers). A frozen server and safe
// mode are planted in guardian.test.ts; a real isolated plugin that crashes in repair-parts.test.ts.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { appendFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { recordAccepted } from "../src/adapters/claude-code/sensors-accepted.ts";
import { defaultSensorPaths, planInstall } from "../src/adapters/claude-code/setup.ts";
import { AuditLog } from "../src/core/audit.ts";
import { writeDoc } from "../src/core/control.ts";
import { saveSettings } from "../src/core/local-model.ts";
import { Journal } from "../src/core/journal.ts";
import { Health, SYMPTOMS } from "../src/core/repair/check.ts";
import type { CheckContext, Symptom } from "../src/core/repair/check.ts";
import { checkContext } from "../src/core/repair/checks.ts";
import { RepairEngine } from "../src/core/repair/engine.ts";
import { foldIncidents } from "../src/core/repair/incident.ts";
import type { Incident, IncidentResult } from "../src/core/repair/incident.ts";
import { Pulse, SILENT_AFTER } from "../src/core/repair/live.ts";
import { REMEDIES } from "../src/core/repair/remedies.ts";
import { findRunning, readServerFile } from "../src/server/server-file.ts";

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })));
const HUMAN = { kind: "human" } as const;

function temp(): { home: string; settingsFile: string; user: string } {
  const user = realpathSync.native(mkdtempSync(path.join(tmpdir(), "zenarch-m6f-")));
  dirs.push(user);
  const home = path.join(user, "data");
  mkdirSync(home);
  mkdirSync(path.join(user, ".claude"));
  return { home, user, settingsFile: path.join(user, ".claude", "settings.json") };
}
interface World extends CheckContext { free: number }
/** A sound document, then its file cut as by a write that stopped, or turned into something else. */
const damaged = (name: string, doc: object, how: "cut" | "typo" = "typo") => (w: World): void => {
  writeDoc(w.home, name, { v: 1, ...doc });
  const file = path.join(w.home, "control", `${name}.json`);
  const text = readFileSync(file, "utf8");
  writeFileSync(file, how === "cut" ? text.slice(0, text.length / 2) : `x${text}`);
};
const installed = (w: World): { hooks: Record<string, unknown> } => planInstall({}, w.sensors).next as { hooks: Record<string, unknown> };
const settings = (w: World, value: unknown): void => writeFileSync(w.settingsFile, typeof value === "string" ? value : JSON.stringify(value));
const auditFile = (home: string): string => path.join(home, "audit", readdirSync(path.join(home, "audit")).filter((n) => n.endsWith(".jsonl")).sort().at(-1)!);

/** `then`: what happens after the human's yes. `same`: the remedy changes nothing, the human must act. */
interface Fault { symptom: Symptom; name: string; plant: (w: World) => void; part: string; remedy: string; result: IncidentResult; then?: "repaired" }
const rules = [{ kind: "run-shell", decision: "deny" }];
const FAULTS: Fault[] = [
  { symptom: "audit-tail-damaged", name: "the last line of the audit log is cut", part: "audit", remedy: "audit-segment", result: "repaired", plant: (w) => {
    new AuditLog(w.home).append({ actor: "human", action: "demo.step", target: "one" });
    appendFileSync(auditFile(w.home), '{"v":1,"seq":2,"ts":"20');
  } },
  { symptom: "audit-clock-back", name: "the clock went back an hour", part: "audit", remedy: "audit-clock-segment", result: "repaired", plant: (w) => void new AuditLog(w.home).append({ actor: "human", action: "demo.step", target: "one" }, { at: new Date(Date.now() + 3_600_000) }) },
  ...([
    ["halt", "halt-stopped", { halted: false }], ["policy", "policy-strict", { state: "on", since: "2026-12-01T00:00:00.000Z", godmode: true }], ["autonomy", "autonomy-strict", { rules }],
    ["approvals", "approvals-none", { approvals: [] }], ["budget-stops", "stops-again", { stops: {} }], ["secrets-audited", "audited-again", { ids: [] }],
  ] as const).map(([doc, remedy, value]): Fault => ({ symptom: "document-damaged", name: `the document ${doc} is damaged`, part: `control:${doc}`, remedy, result: "repaired", plant: damaged(doc, value) })),
  { symptom: "document-damaged", name: "a harmless document was cut", part: "control:quiet-hours", remedy: "document-uncut", result: "repaired", plant: damaged("quiet-hours", { from: "22:00", to: "07:00" }, "cut") },
  { symptom: "document-damaged", name: "a document that may hold your work is damaged", part: "control:limits", remedy: "document-restore", result: "asked", then: "repaired", plant: damaged("limits", { leads: 2 }) },
  { symptom: "document-damaged", name: "a damaged document with no good copy", part: "control:limits", remedy: "document-tell", result: "told", plant: (w) => {
    mkdirSync(path.join(w.home, "control"), { recursive: true });
    writeFileSync(path.join(w.home, "control", "limits.json"), "{");
  } },
  { symptom: "index-unreadable", name: "the index is damaged", part: "index", remedy: "index-remove", result: "repaired", plant: (w) => writeFileSync(path.join(w.home, "index.db"), "this is not a database ".repeat(200)) },
  { symptom: "sensors-missing", name: "the sensors were removed", part: "sensors", remedy: "sensors-put-back", result: "asked", then: "repaired", plant: (w) => (recordAccepted(w.home, w.sensors), settings(w, {})) },
  { symptom: "sensors-partial", name: "one sensor is gone", part: "sensors", remedy: "sensors-put-back", result: "asked", then: "repaired", plant: (w) => {
    recordAccepted(w.home, w.sensors);
    settings(w, { hooks: Object.fromEntries(Object.entries(installed(w).hooks).slice(1)) });
  } },
  { symptom: "sensors-moved", name: "a sensor names a script that is gone, and nobody accepted them", part: "sensors", remedy: "sensors-install", result: "asked", then: "repaired", plant: (w) => {
    settings(w, { hooks: { ...installed(w).hooks, SessionStart: [{ hooks: [{ type: "command", command: 'node "/gone/src/sensors/observe.mjs"' }] }] } });
  } },
  { symptom: "sensors-other-copy", name: "the sensors belong to another copy of ZenArch", part: "sensors", remedy: "sensors-other-tell", result: "told", plant: (w) => {
    const script = path.join(w.home, "other", "src", "sensors", "observe.mjs");
    mkdirSync(path.dirname(script), { recursive: true });
    writeFileSync(script, "");
    settings(w, { hooks: { SessionStart: [{ hooks: [{ type: "command", command: `node "${script.replaceAll("\\", "/")}"` }] }] } });
  } },
  { symptom: "sensors-silent", name: "an agent works and no event arrives", part: "sensors", remedy: "sensors-tell", result: "told", plant: (w) => {
    settings(w, installed(w));
    w.live.sawAgent(new Date(Date.now() - 5 * 60_000).toISOString());
  } },
  { symptom: "settings-unreadable", name: "the settings of the agent tool are not JSON", part: "sensors", remedy: "settings-tell", result: "told", plant: (w) => settings(w, "{ not json") },
  { symptom: "plugin-stopped", name: "a plugin crashed too often", part: "plugin:demo", remedy: "plugin-start", result: "repaired", plant: (w) => {
    let up = false;
    w.live.add("plugin:demo", { start: async () => void (up = true), finding: () => (up ? { state: "ok", evidence: {} } : { state: "broken", symptom: "plugin-stopped", evidence: {} }) });
  } },
  ...([["adapter-retry", "repaired"], ["adapter-tell", "told"]] as const).map(([remedy, result]): Fault => ({ symptom: "adapter-silent", name: `a tool stopped answering (${result})`, part: "adapter:demo", remedy, result, plant: (w) => {
    const pulse: Pulse = new Pulse(async () => (result === "repaired" ? pulse.ok() : pulse.fail()));
    pulse.ok();
    for (let i = 0; i < SILENT_AFTER; i++) pulse.fail();
    w.live.add("adapter:demo", pulse);
  } })),
  { symptom: "model-none", name: "Claude is the assistant and no chat has answered a check", part: "model", remedy: "model-tell", result: "told", plant: (w) => void saveSettings(w.home, { choice: "claude" }) },
  { symptom: "disk-low", name: "little space is left", part: "disk", remedy: "disk-tell", result: "told", plant: (w) => void (w.free = 500 * 1024 * 1024) },
  { symptom: "disk-full", name: "the disk is full", part: "disk", remedy: "disk-tell", result: "told", plant: (w) => void (w.free = 1024) },
];
/** The check itself failed: it says nothing about the part, so nothing is repaired and no incident is written (health.test.ts). */
const NO_FAULT: readonly Symptom[] = ["check-failed", "check-slow"];
/** The guardian sees these from outside the server: killed, below with the real ZenArch; frozen, in guardian.test.ts. */
const GUARDIAN: readonly Symptom[] = ["server-stopped", "server-frozen"];

describe("milestone M6-F: every fault of the list (P6-106)", () => {
  it("the list is whole: each symptom and each remedy of the core has its fault", () => {
    assert.deepEqual([...new Set([...FAULTS.map((f) => f.symptom), ...NO_FAULT, ...GUARDIAN])].sort(), [...SYMPTOMS].sort());
    assert.deepEqual([...new Set(FAULTS.map((f) => f.remedy))].sort(), [...new Set(REMEDIES.map((r) => r.id))].sort());
  });

  for (const f of FAULTS) {
    it(`${f.name}: ${f.then === undefined ? f.result : `${f.result}, then ${f.then}`}`, async () => {
      const { home, settingsFile } = temp();
      const w: World = Object.assign(checkContext(home, { settingsFile }), { free: 1e12 });
      w.freeBytes = async () => w.free;
      f.plant(w);
      const health = new Health(w);
      assert.equal((await health.run()).find((p) => p.part === f.part)?.symptom, f.symptom, "the check sees the planted fault");
      const engine = new RepairEngine(w, health, { confirmMs: 0 });
      const incidents = (): Incident[] => foldIncidents(new Journal(home).readAll().records).filter((i) => i.part === f.part);
      const sound = (): boolean => (engine.state().find((p) => p.part === f.part)?.state ?? "ok") === "ok";
      await engine.round();
      const last = incidents().at(-1);
      assert.deepEqual([last?.symptom, last?.remedy, last?.result], [f.symptom, f.remedy, f.result]);
      assert.equal(sound(), f.result === "repaired");
      if (f.then !== undefined) {
        assert.equal(await engine.answer(f.part, f.remedy, true, HUMAN), f.then);
        assert.deepEqual([sound(), incidents().at(-1)?.allowed], [true, "human"]);
      }
      assert.ok(engine.state().every((p) => p.part === f.part || p.state === "ok"), "no other part was touched");
    });
  }
});

describe("milestone M6-F: the real ZenArch (P6-106)", () => {
  it("killed, with its audit log cut, its index damaged and its sensors removed: it comes back, repairs, and asks", { timeout: 180_000 }, async () => {
    const { home, user, settingsFile } = temp();
    const env: NodeJS.ProcessEnv = { ...process.env, ZENARCH_HOME: home, HOME: user, USERPROFILE: user };
    for (const name of ["CLAUDE_CONFIG_DIR", "ZENARCH_RESTART_TOKEN"]) delete env[name];
    recordAccepted(home, defaultSensorPaths());
    writeFileSync(settingsFile, JSON.stringify(planInstall({}, defaultSensorPaths()).next));
    const until = async <V>(look: () => V | undefined | Promise<V | undefined>, what: string): Promise<V> => {
      for (const end = Date.now() + 60_000; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) {
        const v = await look();
        if (v !== undefined) return v;
      }
      throw new Error(`not in time: ${what}`);
    };
    type View = { state: string; parts: { part: string; state: string }[]; waiting: { part: string; remedy: string }[]; incidents: Incident[] };
    const health = async (): Promise<View | undefined> => {
      const s = readServerFile(home);
      if (s === undefined || (await findRunning(home)) === undefined) return undefined;
      const r = await fetch(`http://127.0.0.1:${s.port}/api/health`, { headers: { "x-zenarch-token": s.token } }).catch(() => undefined);
      const v = r?.ok === true ? ((await r.json()) as View) : undefined;
      return v?.parts.some((p) => p.part === "sensors") ? v : undefined; // the round reached its end part
    };
    const guardian = spawn(process.execPath, [path.resolve("src/cli/zenarch.ts"), "serve", "--guardian", "--port", "0", "--no-paperclip"], { env, stdio: "ignore" });
    try {
      assert.equal((await until(health, "the first start")).state, "ok");
      const first = readServerFile(home)!;
      writeFileSync(path.join(home, "index.db"), "this is not a database ".repeat(200));
      writeFileSync(settingsFile, "{}");
      appendFileSync(auditFile(home), '{"v":1,"seq":99,"ts":"20');
      process.kill(first.pid, "SIGKILL");

      const v = await until(async () => {
        const now = readServerFile(home)?.pid === first.pid ? undefined : await health();
        return now !== undefined && now.waiting.length > 0 ? now : undefined;
      }, "the repairs after the crash");
      assert.deepEqual(v.waiting.map((x) => [x.part, x.remedy]), [["sensors", "sensors-put-back"]]);
      assert.deepEqual(v.parts.filter((p) => p.state !== "ok").map((p) => p.part), ["sensors"]);
      const read = () => new Map(foldIncidents(new Journal(home).readAll().records).map((i) => [i.part, i.result]));
      // The guardian says "repaired" at the first heartbeat of the new server.
      const ends = await until(() => (read().get("server") === "started" ? undefined : read()), "the guardian's record");
      assert.deepEqual([ends.get("server"), ends.get("audit"), ends.get("index"), ends.get("sensors")], ["repaired", "repaired", "repaired", "asked"]);
      assert.equal(readFileSync(settingsFile, "utf8"), "{}", "nothing outside its folder changed without a yes");
    } finally {
      const server = readServerFile(home)?.pid;
      guardian.kill("SIGKILL");
      try {
        if (server !== undefined) process.kill(server, "SIGKILL");
      } catch {
        // it ended with its guardian
      }
      await new Promise((r) => (guardian.exitCode !== null || guardian.signalCode !== null ? r(0) : guardian.once("exit", r)));
      await new Promise((r) => setTimeout(r, 300));
    }
  });
});
