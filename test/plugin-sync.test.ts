import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { managedSettingsPath } from "../src/adapters/claude-code/channel-plugin.ts";
import { channelMode, pluginDiff, pluginMcpText, prepareChannel, syncPluginFiles } from "../src/cli/plugin-sync.ts";

function setup(stale = true) {
  const root = mkdtempSync(path.join(os.tmpdir(), "zen-sync-"));
  const userHome = path.join(root, "u");
  const install = path.join(userHome, ".claude", "plugins", "cache", "zenarch-local", "zenarch", "0.1.0");
  mkdirSync(install, { recursive: true });
  writeFileSync(path.join(userHome, ".claude", "plugins", "installed_plugins.json"), JSON.stringify({ version: 2, plugins: { "zenarch@zenarch-local": [{ scope: "user", installPath: install }] } }));
  if (stale) writeFileSync(path.join(install, ".mcp.json"), JSON.stringify({ mcpServers: { zenarch: { command: "node", args: ["D:/repo/src/cli/zenarch.ts", "mcp"] } } }));
  const input = { home: path.join(root, "h"), userHome, node: "/n/node", bin: "/n/zenarch.js", version: "0.2.2" };
  return { root, install, input };
}

test("the plugin command is the entry of the code that runs now (B)", () => {
  const mcp = JSON.parse(pluginMcpText("/n/node", "/n/dist/zenarch.js", "/h")) as { mcpServers: { zenarch: { command: string; args: string[] } } };
  assert.deepEqual(mcp.mcpServers.zenarch.args, ["/n/dist/zenarch.js", "mcp", "--home", "/h"]);
});

test("a stale installed copy is found and rewritten once, in the marketplace and in the installed folder (B)", () => {
  const s = setup();
  try {
    assert.ok(pluginDiff(s.input).includes("installed:.mcp.json"));
    const written = syncPluginFiles(s.input);
    assert.ok(written.includes("plugins/zenarch/.mcp.json") && written.includes("installed:.mcp.json"));
    assert.equal(readFileSync(path.join(s.install, ".mcp.json"), "utf8"), pluginMcpText("/n/node", "/n/zenarch.js", s.input.home));
    assert.deepEqual(pluginDiff(s.input), []);
    assert.deepEqual(syncPluginFiles(s.input), []);
  } finally {
    rmSync(s.root, { recursive: true, force: true });
  }
});

test("a plugin that is not installed is not created by a sync", () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "zen-sync-"));
  try {
    const input = { home: path.join(root, "h"), userHome: path.join(root, "u"), node: "n", bin: "b", version: "1" };
    assert.deepEqual(syncPluginFiles(input).some((w) => w.startsWith("installed:")), false);
    assert.ok(pluginDiff(input).includes("installed:missing"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("--channels only when the managed list names the plugin and the files are current; else the development flag (A)", () => {
  const home = path.resolve("/u");
  const f: Record<string, unknown> = {
    [path.join(home, ".claude", "plugins", "installed_plugins.json")]: { plugins: { "zenarch@zenarch-local": [{}] } },
    [path.join(home, ".claude", "settings.json")]: {},
    [path.join(home, ".claude.json")]: {},
  };
  const read = (map: Record<string, unknown>) => (file: string): string | undefined => (map[file] === undefined ? undefined : JSON.stringify(map[file]));
  const allow = { [managedSettingsPath("linux")]: { channelsEnabled: true, allowedChannelPlugins: [{ marketplace: "zenarch-local", plugin: "zenarch" }] } };
  assert.equal(channelMode("linux", "/w", home, [], read({ ...f, ...allow })), "plugin");
  assert.equal(channelMode("linux", "/w", home, ["installed:.mcp.json"], read({ ...f, ...allow })), "dev-plugin");
  assert.equal(channelMode("linux", "/w", home, [], read(f)), "dev-plugin");
  assert.equal(channelMode("linux", "/w", home, [], read({ ...f, [path.join(home, ".claude.json")]: { mcpServers: { zenarch: {} } } })), "server");
  assert.equal(channelMode("linux", "/w", home, [], read({})), "server");
});

test("prepareChannel syncs first and so reports a current plugin", () => {
  const s = setup();
  try {
    const r = prepareChannel("linux", "/w", s.input);
    assert.ok(r.written.length > 0);
    assert.notEqual(r.mode, "server");
    assert.deepEqual(pluginDiff(s.input), []);
  } finally {
    rmSync(s.root, { recursive: true, force: true });
  }
});
