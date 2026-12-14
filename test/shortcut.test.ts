// The ZenArch desktop icon (#169): script and file contents are pure; nothing touches the real desktop here.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { runStart } from "../src/cli/background.ts";
import { iconFile, launcherContent, runShortcut, shortcutOnFirstRun, windowsScript } from "../src/cli/shortcut.ts";

const quiet = { out: () => undefined, err: () => undefined };

test("the brand icons ship in assets/", () => {
  assert.ok(existsSync(iconFile("ico")));
  assert.ok(existsSync(iconFile("png")));
});

test("Windows: both .lnk files run node on the CLI with --no-wait, minimized, with the icon", () => {
  const s = windowsScript(true, "C:\\Program Files\\nodejs\\node.exe", "C:\\it's\\zenarch.js", "C:\\a\\zenarch.ico");
  assert.match(s, /'Desktop','Programs'/);
  assert.match(s, /TargetPath = 'C:\\Program Files\\nodejs\\node.exe'/);
  assert.match(s, /Arguments = '"C:\\it''s\\zenarch.js" --no-wait'/);
  assert.match(s, /IconLocation = 'C:\\a\\zenarch.ico,0'/);
  assert.match(s, /WindowStyle = 7/);
  const off = windowsScript(false, "n", "b", "i");
  assert.match(off, /Remove-Item -LiteralPath \$p/);
  assert.doesNotMatch(off, /CreateShortcut/);
});

test("Linux .desktop and the macOS launcher", () => {
  const d = launcherContent("linux", "/usr/bin/node", "/opt/z/zenarch.js", "/opt/z/zenarch-256.png");
  assert.match(d, /Exec="\/usr\/bin\/node" "\/opt\/z\/zenarch.js" --no-wait/);
  assert.match(d, /Icon=\/opt\/z\/zenarch-256.png/);
  assert.match(d, /Terminal=false/);
  assert.equal(launcherContent("darwin", "/n", "/it's.js", ""), "#!/bin/sh\nexec '/n' '/it'\\''s.js' --no-wait\n");
});

test("the first run adds the icon once, and a failure does not break the start", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-sc-"));
  const calls: boolean[] = [];
  assert.equal(shortcutOnFirstRun(home, (on) => void calls.push(on)), true);
  assert.equal(shortcutOnFirstRun(home, (on) => void calls.push(on)), false);
  assert.deepEqual(calls, [true]);
  const other = mkdtempSync(path.join(tmpdir(), "zen-sc-"));
  assert.equal(shortcutOnFirstRun(other, () => assert.fail("no desktop")), false);
});

test("zenarch shortcut on|off", () => {
  const calls: boolean[] = [];
  assert.equal(runShortcut(["on"], quiet, (on) => void calls.push(on)), 0);
  assert.equal(runShortcut(["off"], quiet, (on) => void calls.push(on)), 0);
  assert.deepEqual(calls, [true, false]);
  assert.equal(runShortcut([], quiet, () => undefined), 2);
  assert.equal(runShortcut(["on"], quiet, () => assert.fail("denied")), 1);
});

test("--no-wait starts the server with --open and returns without waiting", async () => {
  const saved = process.env["ZENARCH_HOME"];
  process.env["ZENARCH_HOME"] = mkdtempSync(path.join(tmpdir(), "zen-sc-"));
  try {
    let args: string[] = [];
    const deps = { find: async () => undefined, spawnServer: (_h: string, a: string[]) => ((args = a), { exited: () => false }), open: () => assert.fail("the server opens it"), firstRun: () => false, waitMs: 60_000 };
    assert.equal(await runStart(["--no-wait"], quiet, deps), 0);
    assert.deepEqual(args, ["--open"]);
  } finally {
    if (saved === undefined) delete process.env["ZENARCH_HOME"];
    else process.env["ZENARCH_HOME"] = saved;
  }
});
