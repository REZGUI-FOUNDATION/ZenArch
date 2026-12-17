// P6-133: `zenarch restart` and `zenarch repair`, the routes behind the future buttons. Every home is a temporary
// folder, the settings file of the agent tool is one too, and servers take a free port. The live install is never touched.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach, beforeEach, describe, it } from "node:test";

import { defaultSensorPaths } from "../src/adapters/claude-code/setup.ts";
import { recordAccepted } from "../src/adapters/claude-code/sensors-accepted.ts";
import { auditView } from "../src/server/audit-route.ts";
import { Journal } from "../src/core/journal.ts";
import { Health } from "../src/core/repair/check.ts";
import type { Check } from "../src/core/repair/check.ts";
import { checkContext } from "../src/core/repair/checks.ts";
import { RepairEngine } from "../src/core/repair/engine.ts";
import { IncidentHistory } from "../src/core/repair/history.ts";
import { SharedRepairs } from "../src/core/repair/shared-load.ts";
import { runStart, runStop, type StartDeps } from "../src/cli/background.ts";
import { runRepair, type RepairDeps } from "../src/cli/repair.ts";
import { runRestart, type RestartDeps } from "../src/cli/restart.ts";
import { TOKEN_ENV } from "../src/server/serve.ts";
import { healthRoute, REPAIR_RUN_PATH } from "../src/server/health-route.ts";
import { PHONE_WRITE_PATHS } from "../src/server/phone-listener.ts";
import { startServer } from "../src/server/http.ts";
import { restartRoute } from "../src/server/restart-route.ts";
import { findRunning, readServerFile, type ServerInfo } from "../src/server/server-file.ts";
import { WRITE_PATHS } from "../src/server/guard.ts";

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const saved: Record<string, string | undefined> = {};
let home = "";
let claude = "";
beforeEach(() => {
  for (const k of ["ZENARCH_HOME", "CLAUDE_CONFIG_DIR", "ZENARCH_LANG", TOKEN_ENV]) saved[k] = process.env[k];
  const base = mkdtempSync(path.join(tmpdir(), "zen-p6133-"));
  dirs.push(base);
  home = path.join(base, "home");
  claude = path.join(base, "claude");
  mkdirSync(home);
  mkdirSync(claude);
  process.env["ZENARCH_HOME"] = home;
  process.env["CLAUDE_CONFIG_DIR"] = claude;
  process.env["ZENARCH_LANG"] = "en";
  delete process.env[TOKEN_ENV];
});
afterEach(() => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

const io = () => {
  const out: string[] = [];
  const err: string[] = [];
  return { out, err, io: { out: (s: string) => void out.push(s), err: (s: string) => void err.push(s) } };
};
const freePort = (): Promise<number> => new Promise((resolve) => {
  const s = createServer();
  s.listen(0, "127.0.0.1", () => {
    const { port } = s.address() as { port: number };
    s.close(() => resolve(port));
  });
});
const info: ServerInfo = { pid: 1, port: 3811, token: "t".repeat(40), version: "0.2.2" };
const ok = { freeBytes: async () => 1e12 };

describe("zenarch restart", () => {
  const fake = (over: Partial<RestartDeps>, calls: string[][]): RestartDeps => ({
    find: async () => undefined,
    guarded: async () => false,
    stop: async () => ({ code: 0, err: [] }),
    start: async (args) => (calls.push(args), 0),
    ...over,
  });

  it("while running: stops, then starts on the same port with the guardian, no tab, and hands the token over", async () => {
    const calls: string[][] = [];
    const log: string[] = [];
    let alive = true;
    let tokenSeen: string | undefined;
    const d = fake({ find: async () => (alive ? info : undefined), guarded: async () => true, stop: async () => ((alive = false), log.push("stop"), { code: 0, err: [] }), start: async (a) => (calls.push(a), log.push("start"), (tokenSeen = process.env[TOKEN_ENV]), 0) }, calls);
    writeFileSync(path.join(home, "server.json"), JSON.stringify(info));
    const r = io();
    assert.equal(await runRestart([], r.io, d), 0);
    assert.deepEqual(log, ["stop", "start"]);
    assert.deepEqual(calls, [["--no-open", "--port", "3811"]]);
    assert.equal(tokenSeen, info.token);
    assert.equal(process.env[TOKEN_ENV], undefined, "the hand-over is not left in the environment");
  });

  it("a server that ran without a guardian starts without one", async () => {
    const calls: string[][] = [];
    let stopped = false;
    writeFileSync(path.join(home, "server.json"), JSON.stringify(info));
    await runRestart([], io().io, fake({ find: async () => (calls.length === 0 && !stopped ? info : undefined), stop: async () => ((stopped = true), { code: 0, err: [] }) }, calls));
    assert.deepEqual(calls, [["--no-open", "--port", "3811", "--no-guardian"]]);
  });

  it("while stopped: it only starts, and stops nothing", async () => {
    const calls: string[][] = [];
    const r = io();
    assert.equal(await runRestart([], r.io, fake({ stop: async () => assert.fail("stopped") }, calls)), 0);
    assert.deepEqual(calls, [["--no-open"]]);
    assert.match(r.out.join("\n"), /was not running/);
  });

  it("a server that cannot be stopped is never followed by a second one", async () => {
    const r = io();
    const code = await runRestart([], r.io, fake({ find: async () => info, stop: async () => ({ code: 1, err: ["Cannot stop"] }), start: async () => assert.fail("started") }, []));
    assert.equal(code, 1);
    assert.match(r.err.join("\n"), /could not be stopped/);
    assert.match(r.err.at(-1)!, /^ZEN-SERVE-05: .* Type: zenarch stop$/);
  });

  it("a server that still answers after the stop is not started over", async () => {
    const r = io();
    assert.equal(await runRestart([], r.io, fake({ find: async () => info, start: async () => assert.fail("started") }, [])), 1);
    assert.match(r.err.join("\n"), /still answers/);
  });

  it("a start that fails says so with the log path and exits 1", async () => {
    const r = io();
    const sd: StartDeps = { find: async () => undefined, spawnServer: () => ({ exited: () => true }), open: () => assert.fail("opened"), firstRun: () => false, waitMs: 2000 };
    assert.equal(await runRestart([], r.io, fake({ start: (a, i) => runStart(a, i, sd) }, [])), 1);
    assert.match(r.err.join("\n"), /did not start[\s\S]*server\.log/);
    assert.match(r.err.at(-1)!, /^ZEN-SERVE-03: .* Type: zenarch$/);
  });

  it("a stray argument prints the usage", async () => {
    const r = io();
    assert.equal(await runRestart(["now"], r.io, fake({}, [])), 2);
  });

  it("really: start, restart (new process, same port, same token), stop", { timeout: 120_000 }, async () => {
    const port = await freePort();
    const r = io();
    try {
      assert.equal(await runStart(["--no-open", "--no-paperclip", "--port", String(port)], r.io), 0, r.err.join("\n"));
      const first = readServerFile(home)!;
      assert.equal(first.port, port);
      assert.equal(await runRestart([], r.io), 0, r.err.join("\n"));
      const second = readServerFile(home)!;
      assert.equal(second.port, port);
      assert.equal(second.token, first.token, "an open tab stays signed in");
      assert.notEqual(second.pid, first.pid);
      assert.ok(await findRunning(home));
    } finally {
      await runStop([], r.io);
    }
    assert.equal(await findRunning(home), undefined);
  });
});

/** A health with sensors faked to the level 3 case of the Health page tests, on a real server and the real route. */
async function serving() {
  let broken = true;
  const ctx = checkContext(home, { settingsFile: path.join(claude, "settings.json"), ...ok });
  const none: Check = () => [];
  const sensors: Check = () => [broken ? { part: "sensors", state: "broken", symptom: "sensors-missing", evidence: { missing: 3 } } : { part: "sensors", state: "ok", evidence: {} }];
  const health = new Health(ctx, { disk: none, audit: none, control: none, index: none, plugin: none, adapter: none, sensors });
  const engine = new RepairEngine(ctx, health, { confirmMs: 0, remedies: [{ id: "idx", symptom: "sensors-missing", cause: "entries-removed", steps: ["index.remove"] }], steps: { "index.remove": () => ((broken = false), () => undefined) } });
  const history = new IncidentHistory(home);
  engine.onRecord = (d, at) => history.add(d, at);
  const activity = { inFlight: 0, lastEnd: 0 };
  let restarts = 0;
  const s = await startServer({ home, port: 0, token: "tok", activity, routes: [healthRoute(home, engine, history, new SharedRepairs(home, { repairs: [], problems: [] })), restartRoute(home, activity, () => void restarts++, undefined, 200)] });
  await health.run(); // the parts are seen, nothing is repaired yet
  const call = (at: string, body: object | undefined, headers: Record<string, string> = {}) => new Promise<number>((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port: s.port, method: "POST", path: at, headers: { "x-zenarch-token": "tok", origin: `http://127.0.0.1:${s.port}`, "content-type": "application/json", ...headers } }, (res) => (res.resume(), res.on("end", () => resolve(res.statusCode ?? 0))));
    req.on("error", reject);
    req.end(JSON.stringify(body ?? {}));
  });
  return { s, engine, call, restarts: () => restarts, isBroken: () => broken, close: () => s.close() };
}

describe("the routes behind the buttons", () => {
  it("both writes are listed, none is on the phone listener", () => {
    for (const p of [REPAIR_RUN_PATH, "/api/restart"]) {
      assert.ok(WRITE_PATHS.includes(p));
      assert.ok(!PHONE_WRITE_PATHS.includes(p));
    }
  });

  it("POST /api/restart needs the confirm, is audited, and restarts once after the answer", async () => {
    const t = await serving();
    try {
      assert.equal(await t.call("/api/restart", {}), 400);
      assert.equal(t.restarts(), 0);
      assert.equal(await t.call("/api/restart", { confirm: true }), 200);
      await new Promise((r) => setTimeout(r, 400));
      assert.equal(t.restarts(), 1);
      assert.ok(auditView(home).entries.some((e) => e.action === "server.restart" && e.actor === "board"));
    } finally {
      await t.close();
    }
  });
});

describe("zenarch repair", () => {
  const deps = (over: Partial<RepairDeps> = {}): RepairDeps => ({ find: async () => undefined, fetch, context: ok, ...over });

  it("with nothing wrong: All is well, exit 0, and it says the server is down", async () => {
    const r = io();
    assert.equal(await runRepair([], r.io, deps()), 0, r.out.join("\n"));
    assert.match(r.out.join("\n"), /zenarch restart/);
    assert.match(r.out.join("\n"), /All is well\./);
  });

  it("--json says the same", async () => {
    const r = io();
    assert.equal(await runRepair(["--json"], r.io, deps()), 0);
    const j = JSON.parse(r.out.join("\n")) as { allWell: boolean; server: string; parts: unknown[] };
    assert.deepEqual([j.allWell, j.server, j.parts], [true, "down", []]);
  });

  it("a real fault, the damaged index: shown first, repaired only with --yes", async () => {
    new Journal(home).append("a.b", { n: 1 });
    writeFileSync(path.join(home, "index.db"), "garbage ".repeat(1000));
    const look = io();
    assert.equal(await runRepair([], look.io, deps()), 1);
    assert.match(look.out.join("\n"), /index: The search index cannot be read[\s\S]*Would: Remove the damaged index[\s\S]*level 2: ZenArch does it alone/);
    assert.equal(readFileSync(path.join(home, "index.db"), "utf8").startsWith("garbage"), true, "a look changes nothing");
    const run = io();
    assert.equal(await runRepair(["--yes"], run.io, deps()), 0, run.out.join("\n"));
    assert.match(run.out.join("\n"), /Repaired\./);
    assert.equal(existsSync(path.join(home, "index.db")) ? readFileSync(path.join(home, "index.db"), "utf8").startsWith("garbage") : false, false);
    const again = io();
    assert.equal(await runRepair([], again.io, deps()), 0);
    assert.match(again.out.join("\n"), /All is well/);
  });

  it("a repair that must ask is not run by --yes: it is listed as needs you, and nothing is written", async () => {
    recordAccepted(home, defaultSensorPaths());
    const file = path.join(claude, "settings.json");
    const mine = JSON.stringify({ model: "x" });
    writeFileSync(file, mine);
    const r = io();
    assert.equal(await runRepair(["--yes"], r.io, deps()), 1, r.out.join("\n"));
    const text = r.out.join("\n");
    assert.match(text, /sensors:[\s\S]*Needs you[\s\S]*Health page/);
    assert.equal(readFileSync(file, "utf8"), mine);
    const j = io();
    await runRepair(["--yes", "--json"], j.io, deps());
    assert.equal((JSON.parse(j.out.join("\n")) as { needsYou: unknown[] }).needsYou.length, 1);
  });

  it("through a running server: it reads the live parts, --yes goes through the server's engine", async () => {
    const t = await serving();
    try {
      const find = async (): Promise<ServerInfo> => ({ pid: process.pid, port: t.s.port, token: "tok", version: "x" });
      const look = io();
      assert.equal(await runRepair([], look.io, deps({ find })), 1, look.err.join("\n"));
      assert.match(look.out.join("\n"), /sensors:[\s\S]*Would:/);
      assert.equal(t.isBroken(), true);
      const run = io();
      assert.equal(await runRepair(["--yes"], run.io, deps({ find })), 0, run.out.join("\n") + run.err.join("\n"));
      assert.equal(t.isBroken(), false);
      assert.match(run.out.join("\n"), /Repaired\./);
    } finally {
      await t.close();
    }
  });

  it("a server that does not give the Health page: --yes runs no second engine", async () => {
    const r = io();
    const find = async (): Promise<ServerInfo> => info;
    assert.equal(await runRepair(["--yes"], r.io, deps({ find, fetch: async () => new Response("no", { status: 404 }) })), 1);
    assert.match(r.err.join("\n"), /Nothing was repaired/);
    assert.match(r.err.at(-1)!, /^ZEN-REPAIR-05: .* Type: zenarch restart$/);
  });

  it("a bad flag prints the usage", async () => {
    const r = io();
    assert.equal(await runRepair(["--now"], r.io, deps()), 2);
  });
});
