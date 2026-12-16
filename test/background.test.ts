// Background start and stop (#169): `zenarch` returns at once; `zenarch stop` ends the server.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { isOlder, runStart, runStop, type StartDeps } from "../src/cli/background.ts";
import { version } from "../src/cli/main.ts";
import { readServerFile, writeServerFile, type ServerInfo } from "../src/server/server-file.ts";

const info: ServerInfo = { pid: 1, port: 3705, token: "t".repeat(40), version: "0.1.0" };
let saved: string | undefined;
let home = "";
beforeEach(() => {
  saved = process.env["ZENARCH_HOME"];
  home = mkdtempSync(path.join(tmpdir(), "zen-bg-"));
  process.env["ZENARCH_HOME"] = home;
  process.env["ZENARCH_LANG"] = "en";
});
afterEach(() => {
  delete process.env["ZENARCH_LANG"];
  if (saved === undefined) delete process.env["ZENARCH_HOME"];
  else process.env["ZENARCH_HOME"] = saved;
});

function io(): { out: string[]; err: string[]; io: { out(s: string): void; err(s: string): void } } {
  const out: string[] = [];
  const err: string[] = [];
  return { out, err, io: { out: (s) => void out.push(s), err: (s) => void err.push(s) } };
}

function deps(over: Partial<StartDeps>, opened: string[]): StartDeps {
  return { find: async () => undefined, spawnServer: () => ({ exited: () => false }), open: (u) => void opened.push(u), firstRun: () => false, waitMs: 2000, ...over };
}

test("a running server is reused: no spawn, browser opened, one short line", async () => {
  const opened: string[] = [];
  const r = io();
  let spawned = false;
  const code = await runStart([], r.io, deps({ find: async () => info, spawnServer: () => ((spawned = true), { exited: () => false }) }, opened));
  assert.equal(code, 0);
  assert.equal(spawned, false);
  assert.deepEqual(opened, [`http://127.0.0.1:3705/?token=${info.token}`]);
  assert.deepEqual(r.out, ["ZenArch is open in your browser."]);
});

test("no server: spawns one detached, waits for it, keeps the token out of the output", async () => {
  const opened: string[] = [];
  const r = io();
  let calls = 0;
  let args: string[] = [];
  const find = async (): Promise<ServerInfo | undefined> => (++calls > 2 ? info : undefined);
  const code = await runStart(["--no-paperclip"], r.io, deps({ find, spawnServer: (_h, a) => ((args = a), { exited: () => false }) }, opened));
  assert.equal(code, 0);
  assert.deepEqual(args, ["--no-paperclip", "--guardian"]);
  assert.equal(opened.length, 1);
  assert.ok(!r.out.join("\n").includes(info.token));
});

test("--verbose prints the start URL and the log; --no-open opens nothing", async () => {
  const opened: string[] = [];
  const r = io();
  assert.equal(await runStart(["--no-open", "--verbose"], r.io, deps({ find: async () => info }, opened)), 0);
  assert.equal(opened.length, 0);
  assert.match(r.out.join("\n"), /running on port 3705[\s\S]*token=t{40}[\s\S]*server\.log/);
});

test("a server that exits early is reported with the log path", async () => {
  const r = io();
  const code = await runStart([], r.io, deps({ spawnServer: () => ({ exited: () => true }) }, []));
  assert.equal(code, 1);
  assert.match(r.err.join("\n"), /did not start[\s\S]*server\.log/);
});

test("a bad flag prints usage and starts nothing", async () => {
  const r = io();
  assert.equal(await runStart(["--bogus"], r.io, deps({ spawnServer: () => assert.fail("spawned") }, [])), 2);
  assert.match(r.err.join("\n"), /Usage: zenarch \[--port/);
});

test("stop when nothing runs says so", async () => {
  const r = io();
  assert.equal(await runStop([], r.io, async () => undefined), 0);
  assert.deepEqual(r.out, ["ZenArch is not running."]);
});

test("stop ends the process named by server.json and removes the file", async () => {
  const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
  const gone = new Promise((resolve) => child.once("exit", resolve));
  writeServerFile(home, { ...info, pid: child.pid! });
  let alive = true;
  void gone.then(() => (alive = false));
  const r = io();
  assert.equal(await runStop([], r.io, async () => (alive ? info : undefined)), 0);
  await gone;
  assert.deepEqual(r.out, ["ZenArch stopped."]);
  assert.equal(readServerFile(home), undefined);
});

test("after an upgrade the older running server is ended and the new one starts; the same or a newer one is kept", async () => {
  const now = version();
  for (const [running, replaced] of [["0.0.1", true], [now, false], ["99.0.0", false], ["", false]] as const) {
    const opened: string[] = [];
    const r = io();
    let alive: ServerInfo | undefined = { ...info, version: running };
    let spawned = 0;
    const d = deps({ find: async () => alive, stop: async () => void (alive = undefined), spawnServer: () => ((spawned++, alive = { ...info, version: now }), { exited: () => false }) }, opened);
    assert.equal(await runStart([], r.io, d), 0);
    assert.equal(spawned, replaced ? 1 : 0, running);
    assert.equal(opened.length, 1);
    assert.equal(r.out.some((l) => l.includes("was still running")), replaced);
  }
  assert.equal(isOlder("0.1.0", "0.2.0"), true);
  assert.equal(isOlder("not a version", "0.2.0"), false);
});

test("an older server that cannot be ended is opened, never started twice", async () => {
  const opened: string[] = [];
  const old = { ...info, version: "0.0.1" };
  const code = await runStart([], io().io, deps({ find: async () => old, stop: async () => undefined, spawnServer: () => assert.fail("spawned") }, opened));
  assert.equal(code, 0);
  assert.equal(opened.length, 1);
});
