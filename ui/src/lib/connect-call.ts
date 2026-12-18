// The calls of the connect screen (P6-134): look for gateways, and connect one with its steps as they stream in.
// The key goes only in the body of one request and is not kept: this module has no state.
import { call, post, splitLines } from "./assistant.ts";
import { parseDetect, parseInstalls } from "./connect-screen.ts";
import type { Aim, Found, Install } from "./connect-screen.ts";
import { parseLine } from "./connect-steps.ts";

export const CONNECT_OPEN = "zenarch:connect-open";
/** Ask the cockpit to open the connect screen (from the top bar, Settings or the first-run card). */
export const openConnect = (): void => { window.dispatchEvent(new Event(CONNECT_OPEN)); };

/** What the look found: the gateways that answer or not, and the apps that are installed on this PC (existence only). */
export interface Detected { rows: Found[]; installs: Record<string, Install> }

export async function detect(doFetch: typeof fetch = fetch): Promise<Detected | undefined> {
  const r = await call("/api/assistant/detect", post({}), (v) => { const rows = parseDetect(v); return rows === undefined ? undefined : { rows, installs: parseInstalls(v) }; }, doFetch);
  return r.ok ? r.value : undefined;
}

/** "Start it": the server starts the installed app and waits for its port. `up` is false when it started but does not answer yet. Never throws. */
export async function startApp(kind: string, doFetch: typeof fetch = fetch): Promise<"up" | "slow" | "failed"> {
  const r = await call("/api/gateways/start", post({ kind }), (v) => (typeof v === "object" && v !== null && (v as { up?: unknown }).up === true ? "up" : "slow") as "up" | "slow", doFetch);
  return r.ok ? r.value : "failed";
}

export interface ConnectBody { aim?: Aim; endpoint?: string; key?: string; /** Take the key from the gateway app, on the server: the key never reaches this page. */ keyFrom?: string; model?: string; lang: "en" | "ar"; again?: boolean }

/** POST the connect and give every line to `onLine`. Resolves false when the server could not be asked at all. Never throws. */
export async function connectCall(b: ConnectBody, onLine: (l: Record<string, unknown>) => void, signal: AbortSignal, doFetch: typeof fetch = fetch): Promise<boolean> {
  const body = { ...(b.aim ?? {}), ...(b.endpoint === undefined ? {} : { endpoint: b.endpoint }), ...(b.key === undefined || b.key === "" ? {} : { key: b.key }), ...(b.keyFrom === undefined ? {} : { keyFrom: b.keyFrom }), ...(b.model === undefined ? {} : { model: b.model }), lang: b.lang, ...(b.again === true ? { again: true } : {}) };
  let res: Response;
  try {
    res = await doFetch("/api/assistant/connect", { ...post(body), credentials: "same-origin", signal });
  } catch {
    return false;
  }
  if (!res.ok || res.body === null) {
    const text = await res.text().catch(() => "");
    // The key of the app could not be taken (ZEN-CONN-06): the page falls back to the key field.
    if (res.status === 409 && text.includes("ZEN-CONN-06")) { onLine({ step: "key", state: "failed", code: "needs-key" }); return true; }
    onLine({ step: "reach", state: "failed", code: res.status === 409 ? "error" : "error", error: text.slice(0, 120) });
    return true;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const feed = (chunk: string): void => {
    const { lines, rest } = splitLines(buffer + chunk);
    buffer = rest;
    for (const l of lines) { const o = parseLine(l); if (o) onLine(o); }
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      feed(decoder.decode(value, { stream: true }));
    }
    feed(decoder.decode() + "\n");
  } catch {
    return signal.aborted;
  }
  return true;
}
