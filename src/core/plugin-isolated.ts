// A third-party plugin as a registry Plugin that runs in its own process (task P4-015,
// board 15/12/2026, Q1: only third-party plugins run isolated; bundled plugins stay in the core's process).
// Design: docs/design/P4-001-plugin-isolation.md. The plugin's code is never imported by the core:
// activate() starts a supervised child (plugin-host.ts, plugin-supervisor.ts), and disable stops it.

import { mkdirSync } from "node:fs";

import { AuditLog } from "./audit.ts";
import type { EventBus, EventDef } from "./events.ts";
import type { Manifest } from "./manifest.ts";
import { resolveInside } from "./paths.ts";
import { IsolatedPlugin } from "./plugin-host.ts";
import { PluginSupervisor } from "./plugin-supervisor.ts";
import { item } from "./repair/check.ts";
import type { LiveParts } from "./repair/live.ts";
import { type Plugin, PluginError } from "./registry.ts";

export interface IsolateOptions {
  bus: EventBus;
  /** The events the plugin may subscribe to and emit. */
  events: readonly EventDef<unknown>[];
  /** Heap cap of the child, in MB (plugin-host.ts default). */
  memoryMb?: number;
  /** Restart wait, for tests (plugin-supervisor.ts default). */
  backoffMs?: (n: number) => number;
  /** How long a plugin must stay up after a repair, for tests (default 5 s). */
  stayMs?: number;
  /** Where the plugin reports its state for the health checks (P6-095). */
  live?: LiveParts;
}

const STAY_MS = 5000;

/** The plugin's own data folder: <home>/plugins-data/<name>. */
export function pluginDataDir(home: string, name: string): string {
  return resolveInside(home, `plugins-data/${name.replace(/[^a-z0-9.-]/g, "_")}`);
}

/** Wrap an accepted third-party plugin folder. Refused early: services across processes do not exist yet. */
export function isolatedPlugin(manifest: Manifest, pluginDir: string, entry: string, home: string, o: IsolateOptions): Plugin {
  if (manifest.provides.length > 0 || manifest.requires.length > 0) {
    throw new PluginError(`plugin "${manifest.name}" runs isolated and cannot provide or require services yet`);
  }
  const audit = new AuditLog(home);
  const dataDir = pluginDataDir(home, manifest.name);
  return {
    manifest,
    async activate(ctx) {
      mkdirSync(dataDir, { recursive: true, mode: 0o700 });
      const supervisor = new PluginSupervisor({
        name: manifest.name,
        audit,
        ...(o.backoffMs ? { backoffMs: o.backoffMs } : {}),
        create: (onExit) =>
          new IsolatedPlugin({
            manifest,
            pluginDir,
            entry,
            dataDir,
            bus: o.bus,
            events: o.events,
            ...(o.memoryMb ? { memoryMb: o.memoryMb } : {}),
            onExit: (code, stopped) => {
              onExit(code, stopped);
              if (supervisor.gaveUp) o.live?.onFault("plugin");
            },
            onProblem: (p) => {
              if (p.kind === "denied") audit.append({ actor: "zenarch", action: "plugin.isolated.denied", target: manifest.name, detail: { detail: p.detail.slice(0, 300) } });
            },
          }),
      });
      audit.append({ actor: "zenarch", action: "plugin.isolated.start", target: manifest.name, detail: { dataDir } });
      ctx.onDispose(() => supervisor.disable());
      const unlist = o.live?.add(`plugin:${item(manifest.name)}`, {
        start: () => supervisor.startOnce(o.stayMs ?? STAY_MS),
        finding: () => {
          const evidence = { state: supervisor.state, restarts: supervisor.restarts };
          if (supervisor.gaveUp) return { state: "broken", symptom: "plugin-stopped", evidence };
          return { state: "ok", evidence };
        },
      });
      if (unlist !== undefined) ctx.onDispose(unlist);
      await supervisor.enable({ ...ctx.options });
    },
  };
}
