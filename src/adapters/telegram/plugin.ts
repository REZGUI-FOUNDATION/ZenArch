// The Telegram channel plugin (task P6-023, board Q3: A; design docs/design/P6-020-chat-channel.md, "Telegram").
// An `adapter-bot` plugin that speaks the channel contract (core/channel.ts) and nothing else: long polling with
// getUpdates, so nothing needs to reach the PC from outside; each text message becomes a `channel.message` event
// (the core pairs, drops or hands it on); a `channel.send.telegram` event, which only the core emits after the
// policy engine and the send gate, becomes one sendMessage. It never decides anything and never reads a decision
// file. Off by default: with no token file it does nothing, and a token saved later is picked up without a restart.
// It is a bundled plugin, so it runs in the core's process (P4-015); its only network host is api.telegram.org.
// The token never leaves this file's reads of telegram-bot.key: it is not logged, journaled or audited.
import { clearProblem, reportProblem } from "../../core/problem-log.ts";
import { CHANNEL_MESSAGE, channelSendEvent } from "../../core/channel.ts";
import { MAX_CHANNEL_TEXT } from "../../core/actions.ts";
import type { Plugin, PluginContext } from "../../core/registry.ts";
import { apiBase, getUpdates, sendMessage } from "./client.ts";
import { readTelegramToken } from "./token.ts";

export const CHANNEL = "telegram";

export const MANIFEST = {
  name: "telegram",
  version: "0.1.0",
  kind: "adapter-bot",
  certification: { level: "experimental" }, // set by what `node scripts/adapter-kit.mjs` shows (P6-154)
  sensitivity: "S2",
  permissions: { fs: ["<zenarch home>/telegram-bot.key (read, owner-only)"], net: ["https://api.telegram.org (getUpdates, sendMessage)"], exec: [], actions: [] },
} as const;

export interface TelegramPluginOptions {
  home: string;
  /** The API base; default https://api.telegram.org. Tests pass a loopback http address. */
  api?: string;
  /** Long-poll seconds; default 25. Tests use 0. */
  pollS?: number;
  /** Wait when there is no token or after an error, in ms; default 5000. */
  waitMs?: number;
}

export function createTelegramPlugin(options: TelegramPluginOptions): Plugin {
  return {
    manifest: MANIFEST,
    activate(ctx: PluginContext) {
      const base = apiBase(options.api);
      const pollS = options.pollS ?? 25;
      const waitMs = options.waitMs ?? 5000;
      const stop = new AbortController();
      let offset = 0;
      const sleep = (ms: number) => new Promise<void>((resolve) => { const t = setTimeout(resolve, ms); t.unref(); stop.signal.addEventListener("abort", () => { clearTimeout(t); resolve(); }, { once: true }); });
      const loop = async (): Promise<void> => {
        while (!stop.signal.aborted) {
          const token = readTelegramToken(options.home);
          if (token === undefined) { await sleep(waitMs); continue; }
          try {
            for (const u of await getUpdates(base, token, offset, pollS, stop.signal)) {
              offset = Math.max(offset, u.id + 1);
              const m = u.message;
              if (m === undefined || stop.signal.aborted) continue;
              await ctx.emit(CHANNEL_MESSAGE, { channel: CHANNEL, chat: m.chat, from: m.from, text: m.text.slice(0, MAX_CHANNEL_TEXT), at: new Date(m.date * 1000).toISOString() });
            }
            clearProblem("ZEN-TG-01");
            clearProblem("ZEN-TG-02");
            if (pollS === 0) await sleep(Math.min(waitMs, 20));
          } catch (e) {
            if (stop.signal.aborted) continue;
            // A refused token (HTTP 401 or 404 from the bot API) is another fault than a network that is down.
            reportProblem(/HTTP (?:401|404)\b/.test(e instanceof Error ? e.message : "") ? "ZEN-TG-01" : "ZEN-TG-02", { part: "telegram" });
            await sleep(waitMs);
          }
        }
      };
      ctx.on(channelSendEvent(CHANNEL), async ({ chat, text }) => {
        const token = readTelegramToken(options.home);
        if (token === undefined) return;
        try {
          await sendMessage(base, token, chat, text, stop.signal);
          clearProblem("ZEN-TG-03");
        } catch {
          reportProblem("ZEN-TG-03", { part: "telegram" });
        }
      });
      ctx.onDispose(() => stop.abort());
      void loop();
    },
  };
}
