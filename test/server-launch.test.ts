import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { choiceFlags, launchPlan, parseChoice, readFolders, saveFolder, scriptText, shQuote, detectTerminal, MAX_FOLDERS, WINDOWS_COMMAND } from "../src/core/launch.ts";
import type { LaunchPlan } from "../src/core/launch.ts";
import { auditView } from "../src/server/audit-route.ts";
import { startServer } from "../src/server/http.ts";
import { launchRoute } from "../src/server/launch-route.ts";
import type { DialogResult } from "../src/server/launch-route.ts";

type Res = { status: number; body: string };
function call(port: number, method: string, p: string, headers: Record<string, string>, body?: string): Promise<Res> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: out }));
    });
    req.on("error", reject);
    req.end(body);
  });
}

const decode = (b64: string): string => Buffer.from(b64, "base64").toString("utf16le");

test("launchPlan: Windows with wt, folder only as -d and cwd, EncodedCommand decodes to the exact command", () => {
  const folder = "C:\\My Work;dir";
  const p = launchPlan("win32", { wt: true, folder });
  assert.equal(p.cmd, "wt.exe");
  assert.deepEqual(p.args.slice(0, 5), ["-w", "new", "-d", folder, "powershell.exe"]);
  assert.equal(p.args[5], "-NoExit");
  assert.equal(p.args[6], "-EncodedCommand");
  assert.equal(decode(p.args[7] as string), "$env:ZENARCH_CHAT='1'; claude --dangerously-load-development-channels server:zenarch");
  assert.equal(decode(p.args[7] as string), WINDOWS_COMMAND);
  assert.equal(p.cwd, folder);
});

test("launchPlan: Windows without wt uses cmd start, folder only as cwd", () => {
  const folder = "C:\\work";
  const p = launchPlan("win32", { wt: false, folder });
  assert.equal(p.cmd, "cmd.exe");
  assert.deepEqual(p.args.slice(0, 5), ["/d", "/c", "start", "", "powershell.exe"]);
  assert.equal(decode(p.args[7] as string), WINDOWS_COMMAND);
  assert.ok(!p.args.some((a) => a.includes(folder)));
  assert.equal(p.cwd, folder);
});

test("launchPlan: macOS and Linux run the script, no flag beyond the channels one", () => {
  assert.deepEqual(launchPlan("darwin", { wt: false, folder: "/w", script: "/h/s.command" }), { cmd: "open", args: ["-a", "Terminal", "/h/s.command"], cwd: "/w" });
  assert.deepEqual(launchPlan("linux", { wt: false, folder: "/w", script: "/h/s", terminal: "konsole" }), { cmd: "konsole", args: ["-e", "sh", "/h/s"], cwd: "/w" });
  assert.equal(launchPlan("linux", { wt: false, folder: "/w", script: "/h/s" }).cmd, "x-terminal-emulator");
  const text = scriptText("/it's here");
  assert.equal(text, "#!/bin/sh\ncd '/it'\\''s here' || exit 1\nZENARCH_CHAT=1 exec claude --dangerously-load-development-channels server:zenarch\n");
  assert.equal(shQuote("a'b"), "'a'\\''b'");
  for (const t of [text, WINDOWS_COMMAND]) {
    assert.ok(!/\s-p\b/.test(t) && !t.includes("--print") && !t.includes("skip-permissions"));
  }
});

test("detectTerminal per platform", () => {
  assert.equal(detectTerminal("win32", (n) => n === "wt"), "wt");
  assert.equal(detectTerminal("win32", (n) => n === "powershell"), "powershell");
  assert.equal(detectTerminal("win32", () => false), null);
  assert.equal(detectTerminal("darwin", () => false), "terminal");
  assert.equal(detectTerminal("linux", (n) => n === "konsole" || n === "xterm"), "konsole");
  assert.equal(detectTerminal("linux", () => false), null);
});

test("launch.json keeps at most 8, newest first, drops missing folders", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-lj-"));
  const dirs = Array.from({ length: 10 }, (_, i) => path.join(home, `d${i}`));
  try {
    for (const d of dirs) {
      rmSync(d, { recursive: true, force: true });
      saveFolderDir(home, d);
    }
    const list = readFolders(home);
    assert.equal(list.length, MAX_FOLDERS);
    assert.equal(list[0], dirs[9]);
    rmSync(dirs[9] as string, { recursive: true });
    assert.equal(readFolders(home)[0], dirs[8]);
    assert.equal(saveFolder(home, dirs[3] as string)[0], dirs[3]);
    assert.equal(readFolders(home).filter((f) => f === dirs[3]).length, 1);
    assert.equal(statSync(path.join(home, "launch.json")).isFile(), true);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

function saveFolderDir(home: string, d: string): void {
  mkdirSync(d, { recursive: true });
  saveFolder(home, d);
}

interface Ctx {
  home: string;
  work: string;
  port: number;
  started: LaunchPlan[];
  dialog: { next: DialogResult; gate?: Promise<DialogResult> };
  clock: { t: number };
  get(p: string): Promise<Res>;
  post(p: string, b: unknown, h?: Record<string, string>): Promise<Res>;
}

async function withLaunch(fn: (c: Ctx) => Promise<void>, over: { platform?: NodeJS.Platform; terminal?: string | null; plugin?: boolean | "plugin" | "dev-plugin"; strict?: boolean } = {}): Promise<void> {
  const home = mkdtempSync(path.join(tmpdir(), "zen-launch-"));
  const work = mkdtempSync(path.join(tmpdir(), "zen-lwork-"));
  const started: LaunchPlan[] = [];
  const dialog: { next: DialogResult; gate?: Promise<DialogResult> } = { next: { cancelled: true } };
  const clock = { t: 1_000_000 };
  const terminal = over.terminal === undefined ? "wt" : over.terminal;
  const s = await startServer({
    home,
    port: 0,
    token: "tok",
    routes: [launchRoute(home, { platform: over.platform ?? "win32", detect: () => terminal, start: async (p) => void started.push(p), pick: async () => dialog.gate ?? dialog.next, now: () => clock.t, pluginReady: () => over.plugin ?? false })],
  });
  const base = { "x-zenarch-token": "tok", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" };
  try {
    await fn({
      home, work, port: s.port, started, dialog, clock,
      get: (p) => call(s.port, "GET", p, { "x-zenarch-token": "tok" }),
      // The development-flag paths start only with `advanced: true` (18/12/2026); the helper adds it unless a test is strict.
      post: (p, b, h = base) => call(s.port, "POST", p, h, JSON.stringify(p === "/api/chat/launch" && over.strict !== true && typeof b === "object" && b !== null && !("advanced" in b) ? { ...b, advanced: true } : b)),
    });
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
    rmSync(work, { recursive: true, force: true });
  }
}

test("launch route: GET, 400 without a folder, pick, launch, audit without a path", async () => {
  await withLaunch(async (c) => {
    const g = JSON.parse((await c.get("/api/chat/launch")).body);
    assert.deepEqual(g, { folders: [], terminal: "wt", command: WINDOWS_COMMAND });
    assert.equal((await c.post("/api/chat/launch", {})).status, 400);
    assert.equal(c.started.length, 0);
    // cancel
    assert.deepEqual(JSON.parse((await c.post("/api/chat/pick-folder", {})).body), { cancelled: true });
    // ok
    c.dialog.next = { folder: c.work };
    const picked = JSON.parse((await c.post("/api/chat/pick-folder", {})).body);
    assert.equal(picked.folder, c.work);
    assert.deepEqual(picked.folders, [c.work]);
    // a dialog answer that is not a directory is refused
    c.dialog.next = { folder: path.join(c.work, "nope") };
    assert.equal((await c.post("/api/chat/pick-folder", {})).status, 400);
    // index out of range
    for (const bad of [1, -1, 1.5, "0"]) assert.equal((await c.post("/api/chat/launch", { folder: bad })).status, 400, String(bad));
    assert.equal(c.started.length, 0);
    // launch
    const ok = await c.post("/api/chat/launch", { folder: 0 });
    assert.equal(ok.status, 200);
    const o = JSON.parse(ok.body);
    assert.equal(o.ok, true);
    assert.equal(o.terminal, "wt");
    assert.ok(!Number.isNaN(Date.parse(o.startedAt)));
    assert.equal(c.started.length, 1);
    // Quiet start is off (P1-047 blocked): the development channels confirmation must be visible.
    assert.equal(c.started[0]?.cmd, "wt.exe");
    assert.equal(c.started[0]?.cwd, c.work);
    // 429 inside 5 s, fine after
    assert.equal((await c.post("/api/chat/launch", {})).status, 429);
    assert.equal(c.started.length, 1);
    c.clock.t += 5001;
    assert.equal((await c.post("/api/chat/launch", {})).status, 200);
    assert.equal(c.started.length, 2);
    const entries = auditView(c.home).entries.filter((e) => e.action.startsWith("chat.launch") || e.action === "chat.pick-folder");
    assert.deepEqual(entries.map((e) => e.action).sort(), ["chat.launch", "chat.launch", "chat.pick-folder", "chat.pick-folder"]);
    const audit = JSON.stringify(entries);
    assert.ok(!audit.includes(path.basename(c.work)) && !audit.includes(c.work.replaceAll("\\", "\\\\")));
    assert.ok(audit.includes('"terminal":"wt"'));
  });
});

test("launch route: unavailable dialog is 501, no terminal found gives the copy line, busy dialog is 409", async () => {
  await withLaunch(async (c) => {
    c.dialog.next = { unavailable: true };
    assert.equal((await c.post("/api/chat/pick-folder", {})).status, 501);
    saveFolder(c.home, c.work);
    const r = JSON.parse((await c.post("/api/chat/launch", {})).body);
    assert.deepEqual(r, { ok: false, copy: "ZENARCH_CHAT=1 claude --dangerously-load-development-channels server:zenarch" });
    assert.equal(c.started.length, 0);
    assert.equal(JSON.parse((await c.get("/api/chat/launch")).body).terminal, null);
  }, { platform: "linux", terminal: null });
});

test("launch route on macOS writes the 0700 script and runs open", async () => {
  await withLaunch(async (c) => {
    saveFolder(c.home, c.work);
    assert.equal((await c.post("/api/chat/launch", {})).status, 200);
    const script = path.join(c.home, "launch", "zenarch-chat.command");
    assert.equal(c.started[0]?.cmd, "open");
    assert.deepEqual(c.started[0]?.args, ["-a", "Terminal", script]);
    assert.ok(readFileSync(script, "utf8").includes("ZENARCH_CHAT=1 exec claude --dangerously-load-development-channels server:zenarch"));
    if (process.platform !== "win32") assert.equal(statSync(script).mode & 0o777, 0o700);
  }, { platform: "darwin", terminal: "terminal" });
});

test("launch route: busy dialog 409, cross-origin 403, no token 401, wrong method 405", async () => {
  await withLaunch(async (c) => {
    let release: (v: DialogResult) => void = () => undefined;
    c.dialog.gate = new Promise<DialogResult>((r) => (release = r));
    const first = c.post("/api/chat/pick-folder", {});
    await new Promise((r) => setTimeout(r, 100));
    assert.equal((await c.post("/api/chat/pick-folder", {})).status, 409);
    release({ cancelled: true });
    assert.equal((await first).status, 200);
    delete c.dialog.gate;
    const base = { "x-zenarch-token": "tok", origin: `http://127.0.0.1:${c.port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" };
    const { origin: _o, ...noOrigin } = base;
    assert.equal((await c.post("/api/chat/launch", {}, noOrigin)).status, 403);
    assert.equal((await c.post("/api/chat/pick-folder", {}, { ...base, origin: "http://evil.example" })).status, 403);
    const { "x-zenarch-token": _t, ...noToken } = base;
    assert.equal((await c.post("/api/chat/launch", {}, noToken)).status, 401);
    assert.equal((await call(c.port, "PUT", "/api/chat/launch", base, "{}")).status, 405);
    assert.equal((await call(c.port, "GET", "/api/chat/pick-folder", { "x-zenarch-token": "tok" })).status, 405);
    assert.equal(c.started.length, 0);
  });
});

test("model and effort: allow-listed words only, added after the channels flag", () => {
  assert.deepEqual(parseChoice("opus", "high"), { model: "opus", effort: "high" });
  assert.deepEqual(parseChoice(undefined, ""), {});
  for (const [m, e] of [["opus; rm -rf /", undefined], ["gpt", undefined], [undefined, "ultra"], [3, undefined]]) assert.throws(() => parseChoice(m, e));
  assert.equal(choiceFlags({ model: "sonnet", effort: "max" }), " --model sonnet --effort max");
  assert.ok(scriptText("/w", undefined, { model: "haiku" }).includes("server:zenarch --model haiku\n"));
  const p = launchPlan("win32", { wt: true, folder: "C:\\w", choice: { model: "opus", effort: "low" } });
  const enc = p.args[p.args.indexOf("-EncodedCommand") + 1] ?? "";
  assert.equal(Buffer.from(enc, "base64").toString("utf16le"), `${WINDOWS_COMMAND} --model opus --effort low`);
});

test("permission mode: allow-listed, godmode allowed, never dontAsk (P1-046, board 14/12/2026)", () => {
  assert.deepEqual(parseChoice(undefined, undefined, "plan"), { mode: "plan" });
  assert.equal(choiceFlags(parseChoice(undefined, undefined, "bypassPermissions")), " --permission-mode bypassPermissions");
  for (const m of ["dontAsk", "plan --dangerously-skip-permissions", "bypassPermissions; rm -rf /", 1]) assert.throws(() => parseChoice(undefined, undefined, m));
  assert.equal(choiceFlags({ model: "opus", mode: "acceptEdits" }), " --model opus --permission-mode acceptEdits");
});

test("a launch is minimized only when asked (the --channels path); otherwise in front (18/12/2026)", () => {
  const w = launchPlan("win32", { wt: false, folder: "C:\\w" });
  assert.ok(!w.args.includes("/min"));
  const m = launchPlan("win32", { wt: true, folder: "C:\\w", minimized: true });
  assert.equal(m.cmd, "cmd.exe");
  assert.deepEqual(m.args.slice(0, 5), ["/d", "/c", "start", "", "/min"]);
  assert.equal(launchPlan("win32", { wt: true, folder: "C:\\w" }).cmd, "wt.exe");
  assert.deepEqual(launchPlan("darwin", { wt: false, folder: "/w", script: "/s" }).args, ["-a", "Terminal", "/s"]);
});

test("launch route: without advanced, a development-flag path starts nothing and says so", async () => {
  for (const plugin of [false, "dev-plugin"] as const) {
    await withLaunch(async (c) => {
      saveFolder(c.home, c.work);
      const r = JSON.parse((await c.post("/api/chat/launch", {})).body);
      assert.equal(r.ok, false);
      assert.equal(r.advanced, true);
      assert.equal(c.started.length, 0);
      // no wait before the advanced try
      assert.equal((await c.post("/api/chat/launch", { advanced: true })).status, 200);
      assert.equal(c.started.length, 1);
    }, { plugin, strict: true });
  }
});

test("launch route: a plugin the managed list allows launches with --channels, minimized, no advanced needed (A)", async () => {
  await withLaunch(async (c) => {
    saveFolder(c.home, c.work);
    const r = JSON.parse((await c.post("/api/chat/launch", {})).body);
    assert.equal(r.ok, true);
    assert.equal(r.minimized, true);
    const p = c.started[0] as LaunchPlan;
    assert.ok(p.args.includes("/min"));
    assert.ok(Buffer.from(p.args[p.args.length - 1] as string, "base64").toString("utf16le").includes("claude --channels plugin:zenarch@zenarch-local"));
  }, { plugin: "plugin", strict: true });
});

test("launch route: the plugin with the development flag when it is not allowed, in front (A)", async () => {
  await withLaunch(async (c) => {
    saveFolder(c.home, c.work);
    assert.equal((await c.post("/api/chat/launch", {})).status, 200);
    const p = c.started[0] as LaunchPlan;
    assert.ok(!p.args.includes("/min"));
    const line = Buffer.from(p.args[p.args.length - 1] as string, "base64").toString("utf16le");
    assert.ok(line.includes("claude --dangerously-load-development-channels plugin:zenarch@zenarch-local"));
    assert.ok(!/ --channels /.test(line));
  }, { plugin: "dev-plugin" });
});

test("launch route: model and effort reach the plan; a bad one is 400 and starts nothing", async () => {
  await withLaunch(async (c) => {
    saveFolder(c.home, c.work);
    assert.equal((await c.post("/api/chat/launch", { model: "opus", effort: "nope" })).status, 400);
    assert.equal(c.started.length, 0);
    assert.equal((await c.post("/api/chat/launch", { model: "sonnet", effort: "high" })).status, 200);
    const script = readFileSync(path.join(c.home, "launch", "zenarch-chat.command"), "utf8");
    assert.ok(script.includes("server:zenarch --model sonnet --effort high"));
  }, { platform: "linux", terminal: "xterm" });
});
