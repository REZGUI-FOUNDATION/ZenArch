// REST bridge (task P5-015, design docs/design/P5-003-bridges-connect.md): polls a status URL that a tool
// serves on this PC and journals its bridge event (format v1) when it changes. GET only, loopback only
// (board question Q8 keeps remote hosts out), no user or password in the URL, redirects refused, 5 s
// timeout, 4 KiB at most. An outage is one "bridge.unreachable" record until the next good poll, which
// writes "bridge.reachable". It never sends anything to the tool.
import { MAX_EVENT_BYTES, parseBridgeEvent } from "../../core/bridge-event.ts";
import { Journal } from "../../core/journal.ts";
import { isLoopbackUrl } from "../../core/local-model.ts";
import type { Plugin, PluginContext } from "../../core/registry.ts";

export const MANIFEST = {
  name: "rest-bridge",
  version: "0.1.0",
  kind: "adapter-harness", // a bridge can carry any family; the manifest needs one kind, and most bridged tools are harnesses
  certification: { level: "compatible" }, // set by what `node scripts/adapter-kit.mjs` shows (P6-154)
  sensitivity: "S1",
  permissions: { fs: ["<zenarch home>/events (append)"], net: ["loopback status URLs (GET only)"], exec: [], actions: [] },
} as const;

export interface RestTarget { name: string; url: string }
export interface RestBridgeOptions { home: string; targets: RestTarget[]; pollMs?: number }

/** The target's URL, or a plain sentence why it is refused. Pure. */
export function checkTarget(t: RestTarget): URL | string {
  if (typeof t.name !== "string" || !/^[\w .-]{1,80}$/.test(t.name)) return "a target needs a name (letters, digits, space, . _ -)";
  let url: URL;
  try {
    url = new URL(t.url);
  } catch {
    return `${t.name}: not a URL`;
  }
  if (url.protocol !== "http:" || !isLoopbackUrl(url)) return `${t.name}: only http on this PC (127.0.0.1, localhost, [::1])`;
  if (url.username !== "" || url.password !== "") return `${t.name}: no user or password in the URL`;
  return url;
}

async function readEvent(url: URL): Promise<string> {
  const res = await fetch(url, { method: "GET", redirect: "error", signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  if (Buffer.byteLength(text, "utf8") > MAX_EVENT_BYTES) throw new Error("reply over 4 KiB");
  return text;
}

export function createRestBridgePlugin(options: RestBridgeOptions): Plugin {
  return {
    manifest: MANIFEST,
    activate(ctx: PluginContext) {
      const journal = new Journal(options.home);
      const targets: { name: string; url: URL }[] = [];
      for (const t of options.targets) {
        const u = checkTarget(t);
        if (typeof u === "string") throw new Error(u);
        targets.push({ name: t.name, url: u });
      }
      const pollMs = Math.max(1000, options.pollMs ?? 30_000);
      const last = new Map<string, string>();
      const down = new Set<string>();
      let stopped = false;
      const pollOne = async (t: { name: string; url: URL }): Promise<void> => {
        const source = `rest:${t.name}`;
        try {
          const parsed = parseBridgeEvent(await readEvent(t.url));
          if (!parsed.ok) throw new Error(parsed.reason);
          if (stopped) return;
          if (down.delete(t.name)) journal.append("bridge.reachable", { name: t.name }, { source });
          const key = JSON.stringify({ s: parsed.event.state, m: parsed.event.message });
          if (last.get(t.name) === key) return;
          last.set(t.name, key);
          journal.append("bridge.event", { name: t.name, kind: "tool", ...parsed.event }, { source });
        } catch (error) {
          if (stopped || down.has(t.name)) return;
          down.add(t.name);
          journal.append("bridge.unreachable", { name: t.name, message: (error as Error).message.slice(0, 200) }, { source });
        }
      };
      let busy = false;
      const poll = async (): Promise<void> => {
        if (busy || stopped) return;
        busy = true;
        try {
          await Promise.all(targets.map(pollOne));
        } finally {
          busy = false;
        }
      };
      const timer = setInterval(() => void poll(), pollMs);
      timer.unref();
      ctx.onDispose(() => {
        stopped = true;
        clearInterval(timer);
      });
      void poll();
    },
  };
}
