// The OpenClaw adapter plugin (task P5-023, milestone M5-A; design docs/design/P5-001-second-orchestrator.md).
// Polls a loopback OpenClaw gateway with the read-only client and journals one "orchestrator.agents" record
// only when the snapshot changes. A failure writes one "orchestrator.unreachable" record until the next
// success, which writes "orchestrator.reachable" (as the Paperclip adapter, P4-054). It never sends a
// command to OpenClaw; its only secret is the device key (board Q13), and the device token is not kept.
import { AGENTS_RECORD, REACHABLE_RECORD, UNREACHABLE_RECORD } from "../../core/agents.ts";
import { Journal } from "../../core/journal.ts";
import type { Plugin, PluginContext } from "../../core/registry.ts";
import { Pulse } from "../../core/repair/live.ts";
import type { LiveParts } from "../../core/repair/live.ts";
import { loopbackUrl, readGateway } from "./client.ts";
import { loadDevice } from "./device.ts";
import { toSnapshot } from "./normalize.ts";
import { readGatewaySecret } from "./secret.ts";

/** The port of the Control UI in OpenClaw's configuration docs [TO VERIFY that the gateway uses it by default]. */
export const DEFAULT_URL = "ws://127.0.0.1:18789";
export const SOURCE = "openclaw";

export const MANIFEST = {
  name: "openclaw",
  version: "0.1.0",
  kind: "adapter-orchestrator",
  certification: { level: "experimental" }, // set by what `node scripts/adapter-kit.mjs` shows (P6-154)
  sensitivity: "S1",
  permissions: { fs: ["<zenarch home>/events (append)", "<zenarch home>/openclaw-device.key (owner-only)"], net: [`${DEFAULT_URL} (sessions.list, agents.list; loopback only)`], exec: [], actions: [] },
} as const;

export interface OpenClawPluginOptions {
  home: string;
  url?: string;
  /** Default 30 s; at least 1 s. */
  pollMs?: number;
  /** Where the polls report for the health checks (P6-095). */
  live?: LiveParts;
  /** Reads the sessions.list payload; tests pass a fake. Default: the read-only client. */
  read?: (url: string) => Promise<unknown>;
}

export function createOpenClawPlugin(options: OpenClawPluginOptions): Plugin {
  return {
    manifest: MANIFEST,
    activate(ctx: PluginContext) {
      const url = loopbackUrl(options.url ?? DEFAULT_URL).href;
      const journal = new Journal(options.home);
      const read =
        options.read ??
        (async (u: string) => {
          const token = readGatewaySecret(options.home);
          return (await readGateway(u, loadDevice(options.home), ["sessions.list"], token !== undefined ? { token } : {}))["sessions.list"];
        });
      const fromCtx = ctx.options["pollMs"];
      const pollMs = typeof fromCtx === "number" && Number.isFinite(fromCtx) && fromCtx >= 1000 ? fromCtx : Math.max(1000, options.pollMs ?? 30_000);
      let last: string | undefined;
      let lastError: string | undefined;
      let busy = false;
      const pulse = new Pulse(() => poll(), () => options.live?.onFault("adapter"));
      const unlist = options.live?.add(`adapter:${SOURCE}`, pulse);
      let stopped = false;
      const poll = async (): Promise<void> => {
        if (busy || stopped) return;
        busy = true;
        try {
          const snap = toSnapshot({ id: SOURCE, name: "OpenClaw" }, await read(url));
          const key = JSON.stringify(snap);
          if (!stopped && key !== last) {
            last = key;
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
