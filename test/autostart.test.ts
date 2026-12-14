import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, test } from "node:test";

import { autostartContent, autostartFile } from "../src/cli/autostart.ts";
import { main } from "../src/cli/main.ts";

describe("autostart paths and content (pure)", () => {
  test("Windows: .cmd in the Startup folder that starts the server with no window left", () => {
    const file = autostartFile("win32", { APPDATA: "C:\\Users\\a\\AppData\\Roaming" }, "C:\\Users\\a");
    assert.ok(file.endsWith("Microsoft\\Windows\\Start Menu\\Programs\\Startup\\ZenArch.cmd"), file);
    const c = autostartContent("win32", "C:\\Program Files\\nodejs\\node.exe", "C:\\z\\cli\\zenarch.js");
    assert.equal(c, '@echo off\r\nstart "" /min "C:\\Program Files\\nodejs\\node.exe" "C:\\z\\cli\\zenarch.js" --no-open --no-wait\r\n');
  });
  test("macOS: LaunchAgents plist with RunAtLoad", () => {
    assert.equal(autostartFile("darwin", {}, "/Users/a"), "/Users/a/Library/LaunchAgents/io.github.rezgui-foundation.zenarch.plist");
    const c = autostartContent("darwin", "/usr/local/bin/node", "/opt/z & co/zenarch.js");
    assert.match(c, /<string>\/usr\/local\/bin\/node<\/string>\n\s+<string>\/opt\/z &amp; co\/zenarch\.js<\/string>\n\s+<string>serve<\/string>/);
    assert.match(c, /<key>RunAtLoad<\/key>\n  <true\/>/);
  });
  test("Linux: XDG autostart entry, XDG_CONFIG_HOME respected", () => {
    assert.equal(autostartFile("linux", {}, "/home/a"), "/home/a/.config/autostart/zenarch.desktop");
    assert.equal(autostartFile("linux", { XDG_CONFIG_HOME: "/cfg" }, "/home/a"), "/cfg/autostart/zenarch.desktop");
    const c = autostartContent("linux", "/usr/bin/node", "/opt/my dir/zenarch.js");
    assert.match(c, /^Exec="\/usr\/bin\/node" "\/opt\/my dir\/zenarch\.js" serve$/m);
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
    assert.match(readFileSync(f, "utf8"), process.platform === "win32" ? /--no-wait/ : /serve/);
    assert.match((await run("status")).out, /Autostart: on/);
    assert.match((await run("off")).out, /Nothing deleted/);
    assert.equal(existsSync(f), true);
    assert.equal((await run("off", "--yes")).code, 0);
    assert.equal(existsSync(f), false);
    const again = await run("off", "--yes");
    assert.equal(again.code, 0);
    assert.match(again.out, /already off/);
  });
  test("bad arguments exit 2", async () => {
    assert.equal((await run()).code, 2);
    assert.equal((await run("maybe")).code, 2);
    assert.equal((await run("on", "--nope")).code, 2);
  });
});
