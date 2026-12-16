// /api/policy (P2-115, contract docs/design/P2-030-policy-engine.md): read the policy state, the watch with
// its counts per rule and whether godmode is on; turn the policy on, and godmode on or off (P2-038), from the board's screen. Writes pass readJsonWrite (token,
// same origin, JSON, 16 KiB), carry `confirm: true` set only after the board confirmed in the UI, and save
// with the human source. No plugin, agent or MCP tool reaches it
// (rule 14), and a shell call to it is deny case D3.
import { readPolicy, savePolicy } from "../core/policy-store.ts";
import { watchSummary } from "../core/policy-watch.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

const BOARD = { kind: "human" as const, id: "board" };

export function policyView(home: string, now: Date = new Date()) {
  return { watch: watchSummary(home, now), godmode: readPolicy(home).godmode };
}

export function policyRoute(home: string, now: () => Date = () => new Date()): Route {
  return async (req, res, url) => {
    if (url.pathname !== "/api/policy") return false;
    if (req.method === "GET") {
      try {
        return reply(res, 200, policyView(home, now()));
      } catch (e) {
        return reply(res, 500, { error: (e as Error).message });
      }
    }
    if (req.method !== "POST") return reply(res, 405, { error: "GET or POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
    if (b["confirm"] !== true) return reply(res, 400, { error: "confirm the change first" });
    try {
      if (b["op"] === "turn-on") savePolicy(home, BOARD, { state: "on" }, now());
      else if (b["op"] === "godmode-on" || b["op"] === "godmode-off") savePolicy(home, BOARD, { godmode: b["op"] === "godmode-on" }, now());
      else return reply(res, 400, { error: "unknown op" });
      return reply(res, 200, policyView(home, now()));
    } catch (e) {
      return reply(res, 400, { error: (e as Error).message });
    }
  };
}
