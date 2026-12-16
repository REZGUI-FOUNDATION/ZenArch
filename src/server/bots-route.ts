// The bots registry routes (task P6-072, design docs/design/P6-060-bot-profile.md). GET /api/bots lists the
// bot profiles; POST /api/bots adds one, POST /api/bots/change replaces one and POST /api/bots/remove { id }
// removes one. Every write passes the shared write checks, comes from the human and is audited by the
// core (bot.add, bot.change, bot.remove, bot.refused). A bad profile is refused whole with its first problem.
import type { Source } from "../core/control.ts";
import { addBot, changeBot, listBots, removeBot } from "../core/bots.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export const BOTS_PATH = "/api/bots";
export const BOT_WRITE_PATHS = ["/api/bots", "/api/bots/change", "/api/bots/remove"] as const;
const HUMAN: Source = { kind: "human" };

export function botsRoute(home: string, clock: () => Date = () => new Date()): Route {
  return async (req, res, url) => {
    const p = url.pathname;
    if (!(BOT_WRITE_PATHS as readonly string[]).includes(p)) return false;
    if (p === BOTS_PATH && (req.method === "GET" || req.method === "HEAD")) {
      try {
        return reply(res, 200, { bots: listBots(home) });
      } catch (e) {
        return reply(res, 500, { error: (e as Error).message });
      }
    }
    if (req.method !== "POST") return reply(res, 405, { error: p === BOTS_PATH ? "GET or POST only" : "POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    try {
      if (p === BOTS_PATH) return reply(res, 201, { bot: addBot(home, HUMAN, body, clock()) });
      if (p === "/api/bots/change") return reply(res, 200, { bot: changeBot(home, HUMAN, body, clock()) });
      const id = typeof body === "object" && body !== null ? (body as { id?: unknown }).id : undefined;
      if (typeof id !== "string") return reply(res, 400, { error: "id is the bot's id" });
      removeBot(home, HUMAN, id, clock());
      return reply(res, 200, { bots: listBots(home) });
    } catch (e) {
      const message = (e as Error).message;
      return reply(res, message === "unknown bot" ? 404 : 400, { error: message });
    }
  };
}
