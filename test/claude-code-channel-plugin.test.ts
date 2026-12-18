import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { managedSettingsPath, pluginChannelProblems, pluginChannelReady, PLUGIN_ID } from "../src/adapters/claude-code/channel-plugin.ts";

const HOME = path.resolve("/u");
const files = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  [path.join(HOME, ".claude", "plugins", "installed_plugins.json")]: { version: 2, plugins: { [PLUGIN_ID]: [{ scope: "user" }] } },
  [path.join(HOME, ".claude", "settings.json")]: { enabledPlugins: { [PLUGIN_ID]: true } },
  [managedSettingsPath("linux")]: { channelsEnabled: true, allowedChannelPlugins: [{ marketplace: "zenarch-local", plugin: "zenarch" }] },
  [path.join(HOME, ".claude.json")]: { mcpServers: { other: {} } },
  ...over,
});
const reader = (map: Record<string, unknown>) => (f: string): string | undefined => (map[f] === undefined ? undefined : JSON.stringify(map[f]));
const check = (over: Record<string, unknown> = {}, folder?: string, managed = false) =>
  pluginChannelProblems({ platform: "linux", userHome: HOME, read: reader(files(over)), managed, ...(folder === undefined ? {} : { folder }) });

test("ready when installed, enabled, allowed and not shadowed", () => {
  assert.deepEqual(check(), []);
  assert.equal(pluginChannelReady({ platform: "linux", userHome: HOME, read: reader(files()) }), true);
});

test("each missing piece is a problem", () => {
  assert.deepEqual(check({ [path.join(HOME, ".claude", "plugins", "installed_plugins.json")]: { plugins: {} } }), ["plugin not installed"]);
  assert.deepEqual(check({ [path.join(HOME, ".claude", "settings.json")]: { enabledPlugins: { [PLUGIN_ID]: false } } }), ["plugin disabled"]);
  assert.deepEqual(check({ [managedSettingsPath("linux")]: { channelsEnabled: true, allowedChannelPlugins: [] } }, undefined, true), ["channel not allowed by managed settings"]);
  assert.deepEqual(check({ [managedSettingsPath("linux")]: undefined }, undefined, true), ["channel not allowed by managed settings"]);
  assert.deepEqual(check({ [path.join(HOME, ".claude.json")]: { mcpServers: { zenarch: {} } } }), ["a hand-registered zenarch server shadows the plugin"]);
});

test("a project zenarch server for the launch folder shadows the plugin", () => {
  const claude = { [path.join(HOME, ".claude.json")]: { projects: { [path.resolve("/w/a")]: { mcpServers: { zenarch: {} } } } } };
  assert.deepEqual(check(claude, path.resolve("/w/a")), ["a project zenarch server shadows the plugin"]);
  assert.deepEqual(check(claude, path.resolve("/w/b")), []);
});

test("unreadable or malformed files fail closed (old flag)", () => {
  assert.equal(pluginChannelReady({ platform: "linux", userHome: HOME, read: () => "{ nope" }), false);
  assert.equal(pluginChannelReady({ platform: "linux", userHome: HOME, read: () => undefined }), false);
});

test("managed settings path per platform", () => {
  assert.equal(managedSettingsPath("win32"), "C:\\Program Files\\ClaudeCode\\managed-settings.json");
  assert.equal(managedSettingsPath("darwin"), "/Library/Application Support/ClaudeCode/managed-settings.json");
  assert.equal(managedSettingsPath("linux"), "/etc/claude-code/managed-settings.json");
});

test("the managed allow-list is not needed for the development flag (18/12/2026)", () => {
  assert.deepEqual(check({ [managedSettingsPath("linux")]: undefined }), []);
});
