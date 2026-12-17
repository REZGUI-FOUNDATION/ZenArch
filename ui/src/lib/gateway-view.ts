// The watch of the active gateway (P6-132), as the live event `gateway` and GET /api/assistant carry it, and what the screen does
// with it: the dot and the pill follow it, and when it is down with an offer the chat asks "Go on with Y?". Pure.
export interface WatchState {
  state: "up" | "down" | "needs-key";
  gatewayId: string;
  since: string;
  code?: string;
  offer?: { gatewayId: string; name: string };
  switched?: { from: string; name: string };
}
export interface WatchView { watch: WatchState | null; always: boolean }

const obj = (v: unknown): Record<string, unknown> | undefined => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);
const text = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

export function parseWatchView(v: unknown): WatchView | undefined {
  const o = obj(v);
  if (o === undefined || typeof o["always"] !== "boolean") return undefined;
  if (o["watch"] === null) return { watch: null, always: o["always"] };
  const w = obj(o["watch"]);
  const state = text(w?.["state"]);
  if (w === undefined || (state !== "up" && state !== "down" && state !== "needs-key") || text(w["gatewayId"]) === undefined) return undefined;
  const offer = obj(w["offer"]);
  const sw = obj(w["switched"]);
  const watch: WatchState = { state, gatewayId: text(w["gatewayId"]) as string, since: text(w["since"]) ?? "",
    ...(text(w["code"]) === undefined ? {} : { code: text(w["code"]) as string }),
    ...(offer !== undefined && text(offer["gatewayId"]) !== undefined && text(offer["name"]) !== undefined ? { offer: { gatewayId: text(offer["gatewayId"]) as string, name: text(offer["name"]) as string } } : {}),
    ...(sw !== undefined && text(sw["from"]) !== undefined && text(sw["name"]) !== undefined ? { switched: { from: text(sw["from"]) as string, name: text(sw["name"]) as string } } : {}) };
  return { watch, always: o["always"] };
}

/** The dot of the status pill: up is green, needs a key is ochre, down is red; nothing known yet (or not watched) is green when connected. */
export const watchDot = (w: WatchState | null | undefined): "ready" | "key" | "bad" => (w?.state === "down" ? "bad" : w?.state === "needs-key" ? "key" : "ready");

/** The offer to show in the chat: only while the gateway is down and another saved one answers. */
export const offerNow = (v: WatchView | undefined): { offer: NonNullable<WatchState["offer"]>; always: boolean } | undefined =>
  v?.watch?.state === "down" && v.watch.offer !== undefined ? { offer: v.watch.offer, always: v.always } : undefined;
