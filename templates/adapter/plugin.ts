// TEMPLATE: the plugin. It polls, journals one snapshot only when it changes, and records an outage once
// (orchestrator.unreachable) and its end (orchestrator.reachable). It never writes to the tool.
import { AGENTS_RECORD, REACHABLE_RECORD, UNREACHABLE_RECORD } from "../../src/core/agents.ts";
import { Journal } from "../../src/core/journal.ts";
import type { Plugin, PluginContext } from "../../src/core/registry.ts";
import { ExampleClient } from "./client.ts";
import { toSnapshot } from "./normalize.ts";

export const MANIFEST = {
  name: "example",
  version: "0.1.0",
  kind: "adapter-orchestrator",
  sensitivity: "S1",
  permissions: { fs: ["<zenarch home>/events (append)"], net: ["http://127.0.0.1:3999/api (GET, loopback only)"], exec: [], actions: [] },
} as const;

export function createExamplePlugin(options: { home: string; baseUrl?: string; pollMs?: number }): Plugin {
  return {
    manifest: MANIFEST,
    activate(ctx: PluginContext) {
      const journal = new Journal(options.home);
      const client = new ExampleClient(options.baseUrl);
      let last: string | undefined;
      let down = false;
      let stopped = false;
      const poll = async (): Promise<void> => {
        try {
          const snap = toSnapshot("example", await client.get("/api/agents"));
          if (stopped) return;
          if (down) journal.append(REACHABLE_RECORD, {}, { source: "example" });
          down = false;
          const key = JSON.stringify(snap);
          if (key !== last) journal.append(AGENTS_RECORD, snap, { source: "example" });
          last = key;
        } catch (error) {
          if (stopped || down) return;
          down = true;
          journal.append(UNREACHABLE_RECORD, { message: String((error as Error).message).slice(0, 200) }, { source: "example" });
        }
      };
      const timer = setInterval(() => void poll(), Math.max(1000, options.pollMs ?? 30_000));
      timer.unref();
      ctx.onDispose(() => {
        stopped = true;
        clearInterval(timer);
      });
      void poll();
    },
  };
}
