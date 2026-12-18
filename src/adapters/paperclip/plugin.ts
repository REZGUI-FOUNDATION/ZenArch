// The Paperclip adapter plugin (an agent company, read only). It polls the local server and journals
// one "orchestrator.agents" record per company only when that company's snapshot changes, so an idle
// company writes nothing. A failure writes one "orchestrator.unreachable" record until the next success,
// and the first success after it writes "orchestrator.reachable", so the screen knows the outage ended.
// It never writes to Paperclip, never starts or wakes an agent, and stores no credentials.

import { AGENTS_RECORD, REACHABLE_RECORD, UNREACHABLE_RECORD } from "../../core/agents.ts";
import { Journal } from "../../core/journal.ts";
import type { Plugin, PluginContext } from "../../core/registry.ts";
import { Pulse } from "../../core/repair/live.ts";
import type { LiveParts } from "../../core/repair/live.ts";
import { DEFAULT_BASE_URL, PaperclipClient } from "./client.ts";

export const MANIFEST = {
  name: "paperclip",
  version: "0.1.0",
  kind: "adapter-orchestrator",
  certification: { level: "experimental" }, // set by what `node scripts/adapter-kit.mjs` shows (P6-154)
  sensitivity: "S1",
  permissions: { fs: ["<zenarch home>/events (append)"], net: [`${DEFAULT_BASE_URL}/api (GET, loopback only)`], exec: [], actions: [] },
} as const;

export interface PaperclipPluginOptions {
  home: string;
  baseUrl?: string;
  /** Company ids to read; default: every active company. */
  companies?: string[];
  /** Default 30 s; at least 1 s. */
  pollMs?: number;
  /** Where the polls report for the health checks (P6-095). */
  live?: LiveParts;
}

const SOURCE = "paperclip";

export function createPaperclipPlugin(options: PaperclipPluginOptions): Plugin {
  return {
    manifest: MANIFEST,
    activate(ctx: PluginContext) {
      const journal = new Journal(options.home);
      const client = new PaperclipClient(options.baseUrl);
      const fromCtx = ctx.options["pollMs"];
      const pollMs = typeof fromCtx === "number" && Number.isFinite(fromCtx) && fromCtx >= 1000 ? fromCtx : Math.max(1000, options.pollMs ?? 30_000);
      const last = new Map<string, string>();
      let lastError: string | undefined;
      let busy = false;
      const pulse = new Pulse(() => poll(), () => options.live?.onFault("adapter"));
      const unlist = options.live?.add(`adapter:${SOURCE}`, pulse);
      let stopped = false;
      const poll = async (): Promise<void> => {
        if (busy || stopped) return;
        busy = true;
        try {
          const all = await client.companies();
          const wanted = options.companies ? all.filter((c) => options.companies!.includes(c.id)) : all;
          for (const company of wanted) {
            const snap = await client.snapshot(company);
            const key = JSON.stringify(snap);
            if (stopped || last.get(company.id) === key) continue;
            last.set(company.id, key);
            journal.append(AGENTS_RECORD, snap, { source: SOURCE });
          }
          if (lastError !== undefined && !stopped) journal.append(REACHABLE_RECORD, {}, { source: SOURCE });
          lastError = undefined;
          pulse.ok();
        } catch (error) {
          pulse.fail();
          const message = (error instanceof Error ? error.message : String(error)).slice(0, 200);
          if (!stopped && message !== lastError) {
            lastError = message;
            try {
              journal.append(UNREACHABLE_RECORD, { message }, { source: SOURCE });
            } catch {
              // silent: the journal itself failed: nothing more can be done here
            }
          }
        } finally {
          busy = false;
        }
      };
      const timer = setInterval(() => void (pulse.wait() || poll()), pollMs);
      timer.unref();
      ctx.onDispose(() => {
        stopped = true;
        clearInterval(timer);
        unlist?.();
      });
      void poll();
    },
  };
}
