import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, test } from "node:test";

import { autostartContent, autostartFile, legacyAutostartFile, startupShortcutScript } from "../src/cli/autostart.ts";
import { main } from "../src/cli/main.ts";

describe("autostart paths and content (pure)", () => {
  test("Windows (P1-080): a Startup shortcut through wscript.exe and the icon launcher, no console", () => {
    const file = autostartFile("win32", { APPDATA: "C:\\Users\\a\\AppData\\Roaming" }, "C:\\Users\\a");
    assert.ok(file.endsWith("Microsoft\\Windows\\Start Menu\\Programs\\Startup\\ZenArch.lnk"), file);
    assert.ok(legacyAutostartFile(file).endsWith("Startup\\ZenArch.cmd") || legacyAutostartFile(file).endsWith("Startup/ZenArch.cmd"));
    const c = autostartContent("win32", "C:\\node.exe", "C:\\z\\zenarch.js", "C:\\a\\zenarch-launch.js");
    assert.equal(c, 'Shortcut: wscript.exe //E:JScript "C:\\a\\zenarch-launch.js" "C:\\node.exe" "C:\\z\\zenarch.js" --no-open --no-wait (no window)\n');
    const ps = startupShortcutScript("C:\\it's\\ZenArch.lnk", "C:\\node.exe", "C:\\z\\zenarch.js", "C:\\a\\zenarch-launch.js");
    assert.match(ps, /CreateShortcut\('C:\\it''s\\ZenArch\.lnk'\)/);
    assert.match(ps, /\$l\.TargetPath = \$w; \$l\.Arguments = '\/\/E:JScript "C:\\a\\zenarch-launch\.js" "C:\\node\.exe" "C:\\z\\zenarch\.js" --no-open --no-wait'/);
    assert.match(ps, /\$l\.WindowStyle = 7/);
  });
  test("macOS: LaunchAgents plist with RunAtLoad", () => {
    assert.equal(autostartFile("darwin", {}, "/Users/a"), "/Users/a/Library/LaunchAgents/io.github.rezgui-foundation.zenarch.plist");
    const c = autostartContent("darwin", "/usr/local/bin/node", "/opt/z & co/zenarch.js");
    assert.match(c, /<string>\/usr\/local\/bin\/node<\/string>\n\s+<string>\/opt\/z &amp; co\/zenarch\.js<\/string>\n\s+<string>serve<\/string>\n\s+<string>--guardian<\/string>/);
    assert.match(c, /<key>RunAtLoad<\/key>\n  <true\/>/);
  });
  test("Linux: XDG autostart entry, XDG_CONFIG_HOME respected", () => {
    assert.equal(autostartFile("linux", {}, "/home/a"), "/home/a/.config/autostart/zenarch.desktop");
    assert.equal(autostartFile("linux", { XDG_CONFIG_HOME: "/cfg" }, "/home/a"), "/cfg/autostart/zenarch.desktop");
    const c = autostartContent("linux", "/usr/bin/node", "/opt/my dir/zenarch.js");
    assert.match(c, /^Exec="\/usr\/bin\/node" "\/opt\/my dir\/zenarch\.js" serve --guardian$/m);
    assert.match(c, /^X-GNOME-Autostart-enabled=true$/m);
  });
  test("ZENARCH_AUTOSTART_DIR replaces the folder only", () => {
    assert.equal(path.basename(autostartFile("linux", { ZENARCH_AUTOSTART_DIR: "/t" }, "/h")), "zenarch.desktop");
    assert.ok(autostartFile("linux", { ZENARCH_AUTOSTART_DIR: "/t" }, "/h").includes(`${path.sep}t${path.sep}`));
  });
});

describe("zenarch autostart", () => {
  const saved = process.env["ZENARCH_AUTOSTART_DIR"];
  afterEach(() => {
    if (saved === undefined) delete process.env["ZENARCH_AUTOSTART_DIR"];
    else process.env["ZENARCH_AUTOSTART_DIR"] = saved;
  });
  async function run(...argv: string[]): Promise<{ code: number; out: string; err: string }> {
    const out: string[] = [];
    const err: string[] = [];
    const code = await main(["autostart", ...argv], { out: (s) => void out.push(s), err: (s) => void err.push(s) });
    return { code, out: out.join("\n"), err: err.join("\n") };
  }
  const file = (dir: string): string => autostartFile(process.platform === "win32" ? "win32" : process.platform === "darwin" ? "darwin" : "linux", { ZENARCH_AUTOSTART_DIR: dir }, "/unused");

  test("dry run writes nothing; on --yes writes; off dry run keeps; off --yes removes", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "zen-auto-"));
    process.env["ZENARCH_AUTOSTART_DIR"] = dir;
    const f = file(dir);
    assert.match((await run("status")).out, /Autostart: off/);
    const dry = await run("on");
    assert.equal(dry.code, 0);
    assert.match(dry.out, /Nothing written\. Run again with --yes\./);
    assert.ok(dry.out.includes(f));
    assert.equal(existsSync(f), false);
    assert.equal((await run("on", "--yes")).code, 0);
    if (process.platform === "win32") assert.ok(readFileSync(f).includes(Buffer.from("zenarch-launch.js", "utf16le")), "the .lnk runs the launcher");
    else assert.match(readFileSync(f, "utf8"), /serve/);
    assert.match((await run("status")).out, /Autostart: on/);
    assert.match((await run("off")).out, /Nothing deleted/);
    assert.equal(existsSync(f), true);
    assert.equal((await run("off", "--yes")).code, 0);
    assert.equal(existsSync(f), false);
    const again = await run("off", "--yes");
    assert.equal(again.code, 0);
    assert.match(again.out, /already off/);
  });
  test("Windows: the old ZenArch.cmd counts as on and is removed by on and by off", { skip: process.platform !== "win32" }, async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "zen-auto-"));
    process.env["ZENARCH_AUTOSTART_DIR"] = dir;
    const old = legacyAutostartFile(file(dir));
    writeFileSync(old, "@echo off\r\n");
    assert.match((await run("status")).out, /Autostart: on/);
    assert.equal((await run("on", "--yes")).code, 0);
    assert.equal(existsSync(old), false);
    writeFileSync(old, "@echo off\r\n");
    assert.equal((await run("off", "--yes")).code, 0);
    assert.equal(existsSync(old), false);
    assert.equal(existsSync(file(dir)), false);
  });
  test("bad arguments exit 2", async () => {
    assert.equal((await run()).code, 2);
    assert.equal((await run("maybe")).code, 2);
    assert.equal((await run("on", "--nope")).code, 2);
  });
});
