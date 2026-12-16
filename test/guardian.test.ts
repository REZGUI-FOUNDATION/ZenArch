// The guardian with real processes (P6-093): a server that crashes, freezes or ends on purpose, a guardian that is
// killed, an agent tool that keeps running, and the real `zenarch serve --guardian` from start to `zenarch stop`.
import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { after, describe, it } from "node:test";

import { runStop } from "../src/cli/background.ts";
import { Guardian } from "../src/cli/guardian.ts";
import type { Limits } from "../src/core/guardian.ts";
import { guardianAlive } from "../src/core/guardian-lock.ts";
import { Journal } from "../src/core/journal.ts";
import { AuditLog } from "../src/core/audit.ts";
import { findRunning, readServerFile } from "../src/server/server-file.ts";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const src = (p: string): string => JSON.stringify(pathToFileURL(path.resolve("src", p)).href);
async function until(check: () => boolean | Promise<boolean>, ms = 20_000): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check()) return true;
    await sleep(50);
  }
  return false;
}
const alive = (pid: number): boolean => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

// A stand-in for the server: it joins the guardian with the real code, notes its start, then does what its mode says.
const BEAT = 100;
const FAKE = `import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { joinGuardian, tell, whenAskedToStop } from ${src("cli/guarded.ts")};
joinGuardian(${BEAT});
const dir = process.env.FAKE_DIR;
const modes = readFileSync(dir + "/modes", "utf8").split(",");
const n = existsSync(dir + "/starts") ? readFileSync(dir + "/starts", "utf8").split("\\n").length - 1 : 0;
appendFileSync(dir + "/starts", process.pid + " " + process.argv.slice(3).join(" ") + "\\n");
const mode = modes[Math.min(n, modes.length - 1)];
if (mode === "tool") {
  const { startTerminal } = await import(${src("server/launch-route.ts")});
  await startTerminal({ cmd: process.execPath, args: [dir + "/tool.mjs"], cwd: dir });
}
whenAskedToStop(() => { appendFileSync(dir + "/ended", "asked\\n"); process.exit(0); });
if (mode === "never") process.exit(3);
setInterval(() => {}, 1000);
await tell({ t: "ready", port: 4711 });
if (mode === "crash") setTimeout(() => process.exit(7), 150);
if (mode === "freeze") setTimeout(() => { for (;;); }, 250);
if (mode === "bye") { await tell({ t: "bye", code: 0 }); process.exit(0); }
if (mode === "renew") { await tell({ t: "renew", port: 4711 }); process.exit(0); }
`;
const LIMITS: Limits = { beatMs: BEAT, frozenMs: 1500, startMs: 20_000, waitsMs: [20, 40, 80], windowMs: 60_000, stopMs: 2000 };

function setup(modes: string, limits: Limits = LIMITS) {
  const home = mkdtempSync(path.join(tmpdir(), "zen-guardian-"));
  writeFileSync(path.join(home, "modes"), modes);
  writeFileSync(path.join(home, "fake.mjs"), FAKE);
  process.env["FAKE_DIR"] = home;
  const said: string[] = [];
  const renewed: string[][] = [];
  const shown: string[] = [];
  const guardian = new Guardian({ home, entry: path.join(home, "fake.mjs"), args: ["--open", "--no-paperclip"], limits, say: (l) => void said.push(l), renew: (a) => void renewed.push(a), open: (url) => void shown.push(url) });
  const starts = (): string[] => (existsSync(path.join(home, "starts")) ? readFileSync(path.join(home, "starts"), "utf8").trim().split("\n") : []);
  const incidents = () => new Journal(home).readAll().records.filter((r) => r.type === "repair.incident").map((r) => r.data as { incident: string; try: number; result: string; cause: string; part: string; level: number | null; allowed: string });
  return { home, guardian, said, shown, renewed, starts, incidents };
}
after(() => delete process.env["FAKE_DIR"]);

describe("the guardian (P6-093)", { concurrency: false }, () => {
  it("starts a crashed server again on the same port and records the repair", { timeout: 60_000 }, async () => {
    const t = setup("crash,ok");
    const run = t.guardian.run();
    assert.ok(await until(() => t.incidents().some((i) => i.result === "repaired")));
    t.guardian.stop();
    assert.equal(await run, 0);
    assert.equal(t.starts().length, 2);
    assert.match(t.starts()[0]!, / --open --no-paperclip$/);
    assert.match(t.starts()[1]!, / --no-paperclip --port 4711$/);
    assert.deepEqual(t.incidents().map((i) => [i.part, i.try, i.result, i.cause, i.level]), [["server", 1, "started", "crashed", 1], ["server", 1, "repaired", "crashed", 1]]);
    assert.equal(new Set(t.incidents().map((i) => i.incident)).size, 1);
    assert.equal(new AuditLog(t.home).verify().ok, true);
    assert.equal(readFileSync(path.join(t.home, "ended"), "utf8"), "asked\n", "a wanted stop asks first");
    assert.equal(await guardianAlive(t.home), false);
  });

  it("ends a frozen server and starts it again", { timeout: 60_000 }, async () => {
    const t = setup("freeze,ok");
    const run = t.guardian.run();
    assert.ok(await until(() => t.incidents().some((i) => i.result === "repaired")));
    assert.equal(t.incidents()[0]!.cause, "no-heartbeat");
    assert.equal(alive(Number(t.starts()[0]!.split(" ")[0])), false, "the frozen process is gone");
    t.guardian.stop();
    assert.equal(await run, 0);
  });

  it("after three new starts: safe mode, and the human's two buttons", { timeout: 60_000 }, async () => {
    const t = setup("never,never,never,never,never,ok");
    const run = t.guardian.run();
    assert.ok(await until(() => readServerFile(t.home) !== undefined));
    assert.equal(t.starts().length, 4);
    assert.match(t.starts()[3]!, /--open/, "never ready, so the browser was never opened");
    assert.deepEqual(t.incidents().map((i) => `${i.try}:${i.result}`), ["1:started", "1:rolled-back", "2:started", "2:rolled-back", "3:started", "3:rolled-back", "0:set-aside"]);
    assert.match(t.said.at(-1)!, /Safe mode answers/);
    const safe = readServerFile(t.home)!;
    assert.equal(safe.pid, process.pid);
    assert.deepEqual(t.shown, [`http://127.0.0.1:${safe.port}/?token=${safe.token}`], "the icon has no terminal: the browser shows why");
    assert.equal((await findRunning(t.home))?.port, safe.port, "`zenarch` opens the safe page");
    const origin = `http://127.0.0.1:${safe.port}`;
    const press = (action: string) => fetch(`${origin}/api/safe-mode`, { method: "POST", headers: { "x-zenarch-token": safe.token, origin, "content-type": "application/json" }, body: JSON.stringify({ action, confirm: true }) });
    const since = async () => ((await (await fetch(`${origin}/api/sitrep`, { headers: { "x-zenarch-token": safe.token } })).json()) as { since: string }).since;
    const first = await since();
    assert.equal((await press("retry")).status, 202);
    assert.ok(await until(async () => (await since().catch(() => first)) !== first), "one more failed start, and the page is back at once");
    assert.equal(t.starts().length, 5);
    assert.doesNotMatch(t.starts()[4]!, /--open/, "the page waits by itself: no second tab");
    assert.equal((await press("no-plugins")).status, 202);
    assert.ok(await until(() => t.incidents().at(-1)?.result === "repaired"));
    assert.match(t.starts()[5]!, /--no-plugins/);
    assert.equal(t.incidents().at(-1)!.allowed, "human");
    t.guardian.stop();
    assert.equal(await run, 0);
  });

  it("a wanted stop ends safe mode too", { timeout: 60_000 }, async () => {
    const t = setup("never", { ...LIMITS, waitsMs: [] });
    const run = t.guardian.run();
    assert.ok(await until(() => readServerFile(t.home) !== undefined));
    t.guardian.stop();
    assert.equal(await run, 0);
    assert.equal(readServerFile(t.home), undefined);
    assert.equal(t.starts().length, 1);
  });

  it("a normal end is not a fault; an update hands over to a new guardian", { timeout: 60_000 }, async () => {
    const bye = setup("bye");
    assert.equal(await bye.guardian.run(), 0);
    assert.equal(bye.starts().length, 1);
    const renew = setup("renew");
    assert.equal(await renew.guardian.run(), 0);
    assert.deepEqual(renew.renewed, [["--no-paperclip", "--port", "4711"]]);
    assert.deepEqual(renew.incidents(), []);
  });

  it("a killed guardian leaves no server behind, and never ends an agent tool", { timeout: 60_000 }, async () => {
    const t = setup("tool");
    const ticks = path.join(t.home, "ticks");
    writeFileSync(path.join(t.home, "tool.mjs"), `import { appendFileSync } from "node:fs";
appendFileSync(${JSON.stringify(ticks)}, process.pid + "\\n");
setInterval(() => appendFileSync(${JSON.stringify(ticks)}, "t"), 100);
setTimeout(() => process.exit(0), 60000);
`);
    const main = path.join(t.home, "guardian.mjs");
    writeFileSync(main, `import { Guardian } from ${src("cli/guardian.ts")};
process.exit(await new Guardian({ home: ${JSON.stringify(t.home)}, entry: ${JSON.stringify(path.join(t.home, "fake.mjs"))}, args: [] }).run());
`);
    const guardian = spawn(process.execPath, [main], { stdio: "ignore", env: { ...process.env, FAKE_DIR: t.home } });
    let tool = 0;
    try {
      assert.ok(await until(() => existsSync(ticks) && readFileSync(ticks, "utf8").includes("\nt")), "the tool runs");
      tool = Number.parseInt(readFileSync(ticks, "utf8"), 10);
      const server = Number.parseInt(t.starts()[0]!, 10);
      guardian.kill("SIGKILL");
      assert.ok(await until(() => !alive(server)), "the server ends with its guardian");
      const before = readFileSync(ticks, "utf8").length;
      assert.ok(await until(() => readFileSync(ticks, "utf8").length > before + 5, 10_000), "the tool goes on");
    } finally {
      guardian.kill("SIGKILL");
      if (tool > 0 && alive(tool)) process.kill(tool);
    }
  });
});

describe("zenarch serve --guardian (P6-093)", () => {
  it("comes back on the same port after the server is killed; `zenarch stop` ends both for good", { timeout: 120_000 }, async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-guarded-"));
    const user = mkdtempSync(path.join(tmpdir(), "zen-guarded-user-")); // never the real ~/.claude
    const env = { ...process.env, ZENARCH_HOME: home, HOME: user, USERPROFILE: user };
    const start = (): ChildProcess => spawn(process.execPath, [path.resolve("src/cli/zenarch.ts"), "serve", "--guardian", "--port", "0", "--no-paperclip"], { env, stdio: "ignore" });
    const guardian = start();
    const saved = process.env["ZENARCH_HOME"];
    const ended = new Promise((resolve) => guardian.once("exit", resolve));
    try {
      assert.ok(await until(async () => (await findRunning(home)) !== undefined, 40_000), "it starts");
      const first = readServerFile(home)!;
      assert.notEqual(first.pid, guardian.pid);
      const second = start();
      assert.equal(await new Promise((resolve) => second.once("exit", resolve)), 0, "a second guardian leaves at once");
      process.kill(first.pid, "SIGKILL");
      assert.ok(await until(async () => (await findRunning(home)) !== undefined && readServerFile(home)!.pid !== first.pid, 40_000), "it comes back");
      const again = readServerFile(home)!;
      assert.equal(again.port, first.port);
      assert.equal(again.token, first.token);
      // The guardian writes "repaired" after the server read the journal: the Health page must still say so.
      const server = async (): Promise<{ result: string; interrupted: boolean } | undefined> => {
        const r = await fetch(`http://127.0.0.1:${again.port}/api/health`, { headers: { "x-zenarch-token": again.token } }).catch(() => undefined);
        const i = r?.ok === true ? ((await r.json()) as { incidents: { part: string; result: string; interrupted: boolean }[] }).incidents.find((x) => x.part === "server") : undefined;
        return i === undefined ? undefined : { result: i.result, interrupted: i.interrupted };
      };
      assert.equal((await server())?.interrupted, false, "not called cut short while it starts");
      assert.ok(await until(async () => (await server())?.result === "repaired", 20_000), "the page follows the guardian");
      process.env["ZENARCH_HOME"] = home;
      const out: string[] = [];
      assert.equal(await runStop([], { out: (s) => void out.push(s), err: (s) => void out.push(s) }), 0);
      assert.deepEqual(out, ["ZenArch stopped."]);
      assert.equal(await ended, 0);
      assert.equal(alive(again.pid), false);
      await sleep(1500);
      assert.equal(await findRunning(home), undefined, "nothing started it again");
    } finally {
      if (saved === undefined) delete process.env["ZENARCH_HOME"];
      else process.env["ZENARCH_HOME"] = saved;
      guardian.kill("SIGKILL");
    }
  });
});
