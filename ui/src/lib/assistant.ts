// The local model assistant (#132): the shapes of /api/assistant and /api/chat/local and the calls to them.
// Own code, no DOM. The key is only ever sent in a request body, never kept here, never put in a URL.
import { isMessage } from "./chat.ts";
import type { ChatMessage } from "./chat.ts";
import { parseWatchView } from "./gateway-view.ts";
import type { WatchView } from "./gateway-view.ts";
import { parseActivity } from "./work-status.ts";
import type { Activity } from "./work-status.ts";

/** Window event fired after the local model settings are saved, so the chat target picker reads them again. */
export const ASSISTANT_SAVED = "zenarch:assistant-saved";
export type AssistantChoice = "claude" | "local";

/** One saved local gateway (P1-095): whether its key is saved, never the key. */
export interface SavedGateway { id: string; name: string; endpoint: string; images: boolean; keySet: boolean }

export interface PublicAssistantSettings {
  choice?: AssistantChoice;
  local: { enabled: boolean; endpoint: string; model: string; keySet: boolean; images: boolean };
  gateways: SavedGateway[];
  active?: string;
  /** The watch of the active gateway (P6-132); undefined when the server sent none. */
  gatewayWatch?: WatchView;
}

/** A gateway to add (no id) or to edit. `key: ""` removes its key; no key keeps it. */
export interface GatewayInput { id?: string; name: string; endpoint: string; images?: boolean; key?: string }

export interface AssistantPatch { choice?: AssistantChoice; enabled?: boolean; endpoint?: string; model?: string; key?: string; images?: boolean }

export type TestResult = { ok: true; models: string[]; routes: { id: string; group: "auto" | "fusion" }[] } | { ok: false; error: string };

export type LocalEvent =
  | { kind: "message"; message: ChatMessage }
  | { kind: "delta"; text: string }
  | { kind: "reply"; message: ChatMessage }
  | { kind: "action"; id: string }
  /** What headless Claude is doing now (P6-163); the local model never sends it. */
  | { kind: "activity"; activity: Activity }
  | { kind: "error"; error: string; code?: string };

export type Result<V> = { ok: true; value: V } | { ok: false; error: string };

function obj(v: unknown): Record<string, unknown> | undefined {
  return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
}

function parse(text: string): unknown {
  try { return JSON.parse(text); } catch {
    // silent: text that is not the JSON we asked for is no answer: the caller treats it as undefined
    return undefined;
  }
}

export function parseSettings(v: unknown): PublicAssistantSettings | undefined {
  const o = obj(v);
  const l = obj(o?.["local"]);
  if (!o || !l || typeof l["enabled"] !== "boolean" || typeof l["endpoint"] !== "string" || typeof l["model"] !== "string" || typeof l["keySet"] !== "boolean") return undefined;
  const choice = o["choice"];
  if (choice !== undefined && choice !== "claude" && choice !== "local") return undefined;
  const gateways = (Array.isArray(o["gateways"]) ? o["gateways"] : []).map(obj).filter((g): g is Record<string, unknown> =>
    g !== undefined && typeof g["id"] === "string" && typeof g["name"] === "string" && typeof g["endpoint"] === "string" && typeof g["keySet"] === "boolean")
    .map((g) => ({ id: g["id"] as string, name: g["name"] as string, endpoint: g["endpoint"] as string, images: g["images"] === true, keySet: g["keySet"] as boolean }));
  const active = typeof o["active"] === "string" ? { active: o["active"] } : {};
  const watch = parseWatchView(o["gatewayWatch"]);
  return { ...(choice !== undefined ? { choice } : {}), ...(watch !== undefined ? { gatewayWatch: watch } : {}), local: { enabled: l["enabled"], endpoint: l["endpoint"], model: l["model"], keySet: l["keySet"], images: l["images"] === true }, gateways, ...active };
}

export function parseTest(v: unknown): TestResult | undefined {
  const o = obj(v);
  if (!o) return undefined;
  if (o["ok"] === true && Array.isArray(o["models"]) && o["models"].every((m) => typeof m === "string")) {
    const routes = (Array.isArray(o["routes"]) ? o["routes"] : []).map(obj).filter((r): r is Record<string, unknown> => r !== undefined && typeof r["id"] === "string" && (r["group"] === "auto" || r["group"] === "fusion"))
      .map((r) => ({ id: r["id"] as string, group: r["group"] as "auto" | "fusion" }));
    return { ok: true, models: o["models"] as string[], routes };
  }
  if (o["ok"] === false && typeof o["error"] === "string") return { ok: false, error: o["error"] };
  return undefined;
}

/** One line of the NDJSON stream of POST /api/chat/local; undefined for an empty or unknown line. */
export function parseLocalLine(line: string): LocalEvent | undefined {
  const o = obj(parse(line));
  if (!o) return undefined;
  if (isMessage(o["message"])) return { kind: "message", message: o["message"] };
  if (typeof o["delta"] === "string") return { kind: "delta", text: o["delta"] };
  if (isMessage(o["reply"])) return { kind: "reply", message: o["reply"] };
  if (typeof o["action"] === "string") return { kind: "action", id: o["action"] };
  const activity = parseActivity(o["activity"]);
  if (activity !== undefined) return { kind: "activity", activity };
  if (typeof o["error"] === "string") return { kind: "error", error: o["error"], ...(typeof o["code"] === "string" ? { code: o["code"] } : {}) };
  return undefined;
}

/** Cut a growing text buffer into whole lines; the unfinished tail is returned to be joined with the next chunk. */
export function splitLines(buffer: string): { lines: string[]; rest: string } {
  const parts = buffer.split("\n");
  const rest = parts.pop() ?? "";
  return { lines: parts.filter((l) => l.trim() !== ""), rest };
}

function failure(res: Response, body: string): string {
  const e = obj(parse(body))?.["error"];
  return typeof e === "string" && e !== "" ? e.slice(0, 200) : `HTTP ${res.status}`;
}

export async function call<V>(path: string, init: RequestInit, read: (v: unknown) => V | undefined, doFetch: typeof fetch): Promise<Result<V>> {
  let res: Response;
  try {
    res = await doFetch(path, { credentials: "same-origin", cache: "no-store", ...init });
  } catch {
    return { ok: false, error: "offline" };
  }
  const body = await res.text().catch(() => "");
  if (!res.ok) return { ok: false, error: failure(res, body) };
  const value = read(parse(body));
  return value === undefined ? { ok: false, error: "unexpected answer" } : { ok: true, value };
}

export const post = (body: unknown): RequestInit => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export const getAssistant = (doFetch: typeof fetch = fetch) => call("/api/assistant", {}, parseSettings, doFetch);
export const saveAssistant = (patch: AssistantPatch, doFetch: typeof fetch = fetch) => call("/api/assistant", post(patch), parseSettings, doFetch);

export const saveGateway = (g: GatewayInput, doFetch: typeof fetch = fetch) => call("/api/assistant/gateways", post(g), parseSettings, doFetch);
export const removeGateway = (id: string, doFetch: typeof fetch = fetch) => call("/api/assistant/gateways/remove", post({ id }), parseSettings, doFetch);
export const useGateway = (id: string, model: string, doFetch: typeof fetch = fetch) => call("/api/assistant/use", post({ id, model }), parseSettings, doFetch);

/** Test a gateway (`id` = a saved one, else the active one). Always answers with a TestResult; a network failure is an `ok: false` too. */
export async function testConnection(body: { id?: string; endpoint?: string; key?: string }, doFetch: typeof fetch = fetch): Promise<TestResult> {
  const r = await call("/api/assistant/test", post(body), parseTest, doFetch);
  return r.ok ? r.value : { ok: false, error: r.error };
}

export interface LocalConversation { enabled: boolean; model: string; messages: ChatMessage[] }

export function parseLocalConversation(v: unknown): LocalConversation | undefined {
  const o = obj(v);
  if (!o || typeof o["enabled"] !== "boolean" || typeof o["model"] !== "string" || !Array.isArray(o["messages"]) || !o["messages"].every(isMessage)) return undefined;
  return { enabled: o["enabled"], model: o["model"], messages: o["messages"] as ChatMessage[] };
}

/** The local model's chat, and headless Claude's (board amendment of rule 4, 18/12/2026): the same stream and threads. */
export const LOCAL_CHAT = "/api/chat/local";
export const CLAUDE_CHAT = "/api/chat/claude";
export type ChatBase = typeof LOCAL_CHAT | typeof CLAUDE_CHAT;

/** `thread` is a local conversation id (newchat.ts); the default one keeps the plain address. */
export const getLocalChat = (doFetch: typeof fetch = fetch, thread = "default", base: ChatBase = LOCAL_CHAT) =>
  call(thread === "default" ? base : `${base}?thread=${encodeURIComponent(thread)}`, {}, parseLocalConversation, doFetch);

/** POST one message and read the NDJSON answer line by line; every event goes to `onEvent`. Never throws. */
export async function sendLocal(text: string, onEvent: (e: LocalEvent) => void, doFetch: typeof fetch = fetch, signal?: AbortSignal, files: string[] = [], thread = "default", base: ChatBase = LOCAL_CHAT, mode?: string, again = false): Promise<void> {
  let res: Response;
  try {
    res = await doFetch(base, { ...post({ text, ...(files.length > 0 ? { files } : {}), ...(thread !== "default" ? { thread } : {}), ...(mode !== undefined ? { mode } : {}), ...(again ? { again } : {}) }), credentials: "same-origin", ...(signal ? { signal } : {}) });
  } catch {
    return onEvent(signal?.aborted === true ? { kind: "error", error: "stopped", code: "stopped" } : { kind: "error", error: "offline", code: "offline" });
  }
  if (!res.ok || res.body === null) {
    const body = await res.text().catch(() => "");
    const code = obj(parse(body))?.["code"];
    return onEvent({ kind: "error", error: failure(res, body), ...(typeof code === "string" ? { code } : {}) });
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let ended = false;
  const feed = (chunk: string) => {
    const { lines, rest } = splitLines(buffer + chunk);
    buffer = rest;
    for (const line of lines) {
      const e = parseLocalLine(line);
      if (e) { if (e.kind === "reply" || e.kind === "error") ended = true; onEvent(e); }
    }
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      feed(decoder.decode(value, { stream: true }));
    }
    feed(decoder.decode() + "\n");
  } catch {
    if (!ended) return onEvent(signal?.aborted === true ? { kind: "error", error: "stopped", code: "stopped" } : { kind: "error", error: "offline", code: "offline" });
  }
  if (!ended) onEvent({ kind: "error", error: "the answer ended early", code: "cut-off" });
}

/** The next list after one event (pure: messages are never added twice). */
export function applyEvent(all: ChatMessage[], e: LocalEvent): ChatMessage[] {
  if ((e.kind === "message" || e.kind === "reply") && !all.some((x) => x.id === e.message.id)) return [...all, e.message];
  return all;
}

/** True when the answer to `getAssistant` came from the phone's door: it has no assistant settings (404), and it limits
 *  requests (429), which the PC's own page never meets there (P6-121). Pure. */
export const isPhoneDoor = (error: string): boolean => error === "HTTP 404" || error === "HTTP 429";
