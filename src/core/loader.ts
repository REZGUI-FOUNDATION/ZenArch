// The plugin loader: read a plugin folder from disk, and apply a merged config to the registry.
// A plugin folder holds a package.json with a "zenarch" manifest field and a "main" entry file
// whose default export has an activate(ctx) function. Only local folders are loaded: no download.
// A third-party plugin is loaded with `lockHome`: its folder must hash to the line the human accepted
// (P4-021, docs/design/P4-002-plugin-check.md), checked before any of its code runs. Bundled plugins skip it.
// A third-party plugin also runs in its own process (P4-015, board Q1): its code is never imported here.

import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { AuditLog } from "./audit.ts";
import { type ConfigLayer, pluginSettings } from "./config.ts";
import { parseManifest } from "./manifest.ts";
import { resolveInside } from "./paths.ts";
import { type IsolateOptions, isolatedPlugin } from "./plugin-isolated.ts";
import { lockedHash } from "./plugin-lock.ts";
import { treeHash } from "./plugin-tree.ts";
import { type Plugin, PluginError, type Registry } from "./registry.ts";

/**
 * Read a plugin folder. The manifest is checked here; the entry file must stay inside the folder.
 * With `lockHome` the plugin is third-party: it must be accepted, and it runs isolated with `isolate`.
 */
export async function loadPluginDir(dir: string, options: { lockHome?: string; isolate?: IsolateOptions } = {}): Promise<Plugin> {
  const root = path.resolve(dir);
  const pkgFile = resolveInside(root, "package.json");
  let pkg: unknown;
  try {
    pkg = JSON.parse(readFileSync(pkgFile, "utf8"));
  } catch (error) {
    throw new PluginError(`cannot read ${pkgFile}: ${(error as Error).message}`);
  }
  if (typeof pkg !== "object" || pkg === null) throw new PluginError(`${pkgFile} is not a JSON object`);
  const fields = pkg as { zenarch?: unknown; main?: unknown };
  const manifest = parseManifest(fields.zenarch);
  if (typeof fields.main !== "string" || fields.main === "") {
    throw new PluginError(`plugin "${manifest.name}" has no "main" entry in package.json`);
  }
  if (options.lockHome !== undefined) checkLock(options.lockHome, manifest.name, root);
  const entry = resolveInside(root, fields.main);
  if (options.lockHome !== undefined) {
    if (options.isolate === undefined) throw new PluginError(`plugin "${manifest.name}" is third-party and runs isolated: pass the event bus and its events`);
    return isolatedPlugin(manifest, root, entry, options.lockHome, options.isolate);
  }
  const mod = (await import(pathToFileURL(entry).href)) as { default?: unknown };
  const exported = mod.default as { activate?: unknown } | undefined;
  if (typeof exported?.activate !== "function") {
    throw new PluginError(`plugin "${manifest.name}": the default export of ${fields.main} has no activate()`);
  }
  const activate = exported.activate as Plugin["activate"];
  return { manifest, activate: (ctx) => activate.call(exported, ctx) };
}

// Refuse a plugin that was never accepted, or whose files changed since; a change is audited.
function checkLock(home: string, name: string, root: string): void {
  const want = lockedHash(home, name);
  if (want === undefined) throw new PluginError(`plugin "${name}" was never accepted: run zenarch plugins check, then accept`);
  const got = treeHash(root).hash;
  if (got === want) return;
  new AuditLog(home).append({ actor: "zenarch", action: "plugin.check.mismatch", target: name, detail: { locked: want, found: got } });
  throw new PluginError(`plugin "${name}" changed since it was accepted (${want.slice(0, 12)} -> ${got.slice(0, 12)}); not loaded`);
}

/**
 * Make the registry match the config: plugins turned off are disabled first,
 * then the others are enabled in the order given, with their options.
 * A plugin already enabled keeps running; new options apply after it is disabled and enabled again.
 */
export async function applyConfig(registry: Registry, config: ConfigLayer, order: readonly string[]): Promise<void> {
  for (const name of [...order].reverse()) {
    if (!pluginSettings(config, name).enabled && registry.state(name) === "enabled") await registry.disable(name);
  }
  for (const name of order) {
    const settings = pluginSettings(config, name);
    if (settings.enabled) await registry.enable(name, settings.options);
  }
}
