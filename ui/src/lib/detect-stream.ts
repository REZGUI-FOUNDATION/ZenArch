// The look for gateways as a stream (P6-163): the server sends the installs, the places it asks, then each place as soon as it
// answered. A slow gateway keeps only its own tile "looking"; the others fill at once. Pure parts and one call, no DOM.
import { splitLines } from "./assistant.ts";
import { parseDetect, parseInstalls } from "./connect-screen.ts";
import type { Found, Install } from "./connect-screen.ts";

export interface Place { kind: string; port: number; gatewayId?: string }
export type DetectPart = { kind: "installs"; installs: Record<string, Install> } | { kind: "expect"; places: Place[] } | { kind: "row"; row: Found } | { kind: "done" };

const obj = (v: unknown): Record<string, unknown> | undefined => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);

/** One line of the stream; anything else is undefined. */
export function parseDetectLine(line: string): DetectPart | undefined {
  let v: unknown;
  try {
    v = JSON.parse(line);
  } catch {
    // silent: a line that is not JSON is not part of the answer
    return undefined;
  }
  const o = obj(v);
  if (o === undefined) return undefined;
  if (o["done"] === true) return { kind: "done" };
  if (Array.isArray(o["installs"])) return { kind: "installs", installs: parseInstalls(o) };
  if (Array.isArray(o["expect"])) {
    const places = o["expect"].map(obj).filter((p): p is Record<string, unknown> => p !== undefined && typeof p["kind"] === "string" && typeof p["port"] === "number")
      .map((p) => ({ kind: p["kind"] as string, port: p["port"] as number, ...(typeof p["gatewayId"] === "string" ? { gatewayId: p["gatewayId"] } : {}) }));
    return { kind: "expect", places };
  }
  const row = parseDetect({ gateways: [o["gateway"]] })?.[0];
  return row === undefined ? undefined : { kind: "row", row };
}

const same = (p: Place, r: Found): boolean => p.kind === r.kind && p.port === r.port && p.gatewayId === r.gatewayId;

/** The tile `id` still waits for an answer: a place of its kind has not answered and none of its kind is ready yet. */
export function stillLooking(id: string, places: readonly Place[] | undefined, rows: readonly Found[], done: boolean): boolean {
  if (done) return false;
  if (places === undefined) return true;
  // The id of a tile, as localTiles makes it: the kind, or `gw:` and the saved id or the port for another gateway.
  const mine = (p: Place | Found): boolean => (p.kind === "other" ? `gw:${p.gatewayId ?? p.port}` === id : p.kind === id);
  if (rows.some((r) => mine(r) && r.state === "ready")) return false;
  return places.some((p) => mine(p) && !rows.some((r) => same(p, r)));
}

/** POST /api/assistant/detect with `stream`, giving each part to `onPart`. Resolves false when the answer did not come whole. */
export async function detectStream(onPart: (p: DetectPart) => void, signal?: AbortSignal, doFetch: typeof fetch = fetch): Promise<boolean> {
  let res: Response;
  try {
    res = await doFetch("/api/assistant/detect", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ stream: true }), credentials: "same-origin", cache: "no-store", ...(signal === undefined ? {} : { signal }) });
  } catch {
    // silent: no answer at all: the caller falls back to the one-shot look
    return false;
  }
  if (!res.ok || res.body === null) return false;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let done = false;
  const feed = (chunk: string): void => {
    const { lines, rest } = splitLines(buffer + chunk);
    buffer = rest;
    for (const l of lines) {
      const p = parseDetectLine(l);
      if (p === undefined) continue;
      if (p.kind === "done") done = true;
      onPart(p);
    }
  };
  try {
    for (;;) {
      const r = await reader.read();
      if (r.done) break;
      feed(decoder.decode(r.value, { stream: true }));
    }
    feed(`${decoder.decode()}\n`);
  } catch {
    // silent: the stream broke (closed or stopped): the caller sees an answer that is not whole
    return false;
  }
  return done;
}
