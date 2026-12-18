// The gateway panel (P5-071): which rows to draw, which saved gateway is picked first, and the call that asks one model once.
// The answer is a draft of an untrusted model. It lives in the page only. Pure but for `askGateway`.
import { call, post } from "./assistant.ts";
import { localTiles } from "./connect-screen.ts";
import type { Found, Tile } from "./connect-screen.ts";

export interface Draft { gatewayId: string; gatewayName: string; model: string; text: string; warning: string }
export type AskOutcome = { ok: true; draft: Draft } | { ok: false; code: string };

const obj = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});

/** The rows of the panel: OmniRoute and FreeLLMAPI always, then what else was found or saved. Ollama shows only when found. */
export const panelTiles = (rows: readonly Found[] | undefined): Tile[] => localTiles(rows).filter((t) => t.id !== "ollama" || t.dot !== "off");

/** The gateways the ask box may use: saved and ready. */
export const askable = (tiles: readonly Tile[]): Tile[] => tiles.filter((t) => t.saved && t.dot === "ready");

/** The gateway picked first: OmniRoute when saved and ready, else FreeLLMAPI, else the first other one. */
export function defaultGateway(tiles: readonly Tile[]): Tile | undefined {
  const list = askable(tiles);
  return list.find((t) => t.id === "omniroute") ?? list.find((t) => t.id === "freellmapi") ?? list[0];
}

/** The id the server knows a saved tile by. */
export const gatewayIdOf = (t: Tile | undefined): string | undefined => (t !== undefined && "gatewayId" in t.aim ? t.aim.gatewayId : undefined);

/** The answer of POST /api/gateways/ask: a draft, or a code. Anything else is the general error. */
export function parseAsk(v: unknown): AskOutcome {
  const o = obj(v);
  if (o["draft"] === true && typeof o["text"] === "string" && typeof o["gatewayId"] === "string" && typeof o["model"] === "string") {
    return { ok: true, draft: { gatewayId: o["gatewayId"], gatewayName: typeof o["gatewayName"] === "string" ? o["gatewayName"] : o["gatewayId"], model: o["model"], text: o["text"], warning: typeof o["warning"] === "string" ? o["warning"] : "" } };
  }
  return { ok: false, code: typeof o["code"] === "string" ? o["code"] : "error" };
}

/** Ask once. Never throws: a failed call is a code (`offline` when the page could not reach ZenArch). */
export async function askGateway(body: { gatewayId: string; model: string; prompt: string }, doFetch: typeof fetch = fetch): Promise<AskOutcome> {
  const r = await call("/api/gateways/ask", post(body), (v) => parseAsk(v), doFetch);
  return r.ok ? r.value : { ok: false, code: r.error === "offline" ? "offline" : "error" };
}
