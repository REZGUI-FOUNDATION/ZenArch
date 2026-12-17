// A small client for a local OpenAI-compatible gateway (#132). Own code, no dependency.
// Every URL is checked to be loopback again right before the request, redirects are refused, and the key
// goes only into the authorization header: no error text below ever contains the key or a response body.
import { routesOf } from "./model-choice.ts";
import { isLoopbackUrl } from "./local-model.ts";

export const MAX_REPLY = 32000;
export const MAX_MODELS = 5000;
// 5000 ids with the extra fields a gateway adds to each fit in 4 MiB; 1 MiB could cut a long list.
const MAX_JSON_BYTES = 4 * 1024 * 1024;
const CHAT_TIMEOUT_MS = 120_000;

/** One part of a user turn that carries an image (#142): OpenAI content parts. */
export type ContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

export interface ChatTurn {
  role: "system" | "user" | "assistant";
  content: string | ContentPart[];
}

export interface ChatCompletionOptions {
  endpoint: string;
  key?: string | undefined;
  model: string;
  messages: ChatTurn[];
  onDelta: (piece: string) => void;
  signal?: AbortSignal;
  /** Test hook; the default is 120 s for the whole reply. */
  timeoutMs?: number;
}

export function gatewayUrl(endpoint: string, path: string): URL {
  let url: URL;
  try {
    url = new URL(`${endpoint.replace(/\/+$/, "")}${path}`);
  } catch {
    throw new Error("the endpoint is not a URL");
  }
  if (!isLoopbackUrl(url) || url.username !== "" || url.password !== "") throw new Error("the gateway must be on a loopback address");
  return url;
}

function headers(key: string | undefined, json: boolean): Record<string, string> {
  const h: Record<string, string> = { accept: json ? "application/json" : "text/event-stream, application/json" };
  if (json) h["content-type"] = "application/json";
  if (key !== undefined && key !== "") h["authorization"] = `Bearer ${key}`;
  return h;
}

// fetch errors carry text we do not control; map them to fixed sentences.
async function call(url: URL, init: RequestInit, signal: AbortSignal, caller?: AbortSignal): Promise<Response> {
  try {
    return await fetch(url, { ...init, redirect: "error", signal });
  } catch (e) {
    if (caller?.aborted === true) throw new Error("stopped");
    if (signal.aborted) throw new Error("the gateway took too long");
    const cause = (e as { cause?: { message?: unknown } }).cause?.message;
    if (typeof cause === "string" && cause.includes("redirect")) throw new Error("the gateway answered with a redirect, which is refused");
    throw new Error("could not reach the gateway");
  }
}

export async function readCapped(res: Response, limit: number): Promise<string> {
  const reader = res.body?.getReader();
  if (reader === undefined) return "";
  const decoder = new TextDecoder();
  let out = "";
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > limit) {
      await reader.cancel();
      throw new Error("the gateway answer is too large");
    }
    out += decoder.decode(value, { stream: true });
  }
  return out + decoder.decode();
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("the gateway did not answer with JSON");
  }
}

/** The model ids of GET <endpoint>/models: strings only, the automatic routes first, then the rest sorted, at most 5000 (routes are never cut). */
export async function listModels(endpoint: string, key?: string, timeoutMs = 10_000): Promise<string[]> {
  const url = gatewayUrl(endpoint, "/models");
  const res = await call(url, { method: "GET", headers: headers(key, true) }, AbortSignal.timeout(timeoutMs));
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error(`HTTP ${res.status}`);
  }
  const data = (parseJson(await readCapped(res, MAX_JSON_BYTES)) as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) throw new Error("the gateway sent no model list");
  const ids = data.map((m: unknown) => (m as { id?: unknown } | null)?.id).filter((id): id is string => typeof id === "string" && id !== "");
  const sorted = [...new Set(ids)].sort();
  const routes = new Set(routesOf(sorted).map((r) => r.id));
  return [...sorted.filter((id) => routes.has(id)), ...sorted.filter((id) => !routes.has(id))].slice(0, MAX_MODELS);
}

function deltaOf(data: string): string {
  try {
    const content = (parseJson(data) as { choices?: { delta?: { content?: unknown } }[] }).choices?.[0]?.delta?.content;
    return typeof content === "string" ? content : "";
  } catch {
    return ""; // a keep-alive or an odd line is skipped
  }
}

/** POST <endpoint>/chat/completions with stream: true; returns the whole reply (at most 32000 characters). */
export async function chatCompletion(o: ChatCompletionOptions): Promise<string> {
  const url = gatewayUrl(o.endpoint, "/chat/completions");
  const signal = AbortSignal.any([AbortSignal.timeout(o.timeoutMs ?? CHAT_TIMEOUT_MS), ...(o.signal === undefined ? [] : [o.signal])]);
  const res = await call(url, { method: "POST", headers: headers(o.key, true), body: JSON.stringify({ model: o.model, messages: o.messages, stream: true }) }, signal, o.signal);
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error(`HTTP ${res.status}`);
  }
  let reply = "";
  // Returns true when the cap is reached.
  const take = (piece: string): boolean => {
    const fit = piece.slice(0, MAX_REPLY - reply.length);
    if (fit !== "") {
      reply += fit;
      o.onDelta(fit);
    }
    return reply.length >= MAX_REPLY;
  };
  try {
    if ((res.headers.get("content-type") ?? "").toLowerCase().includes("text/event-stream")) {
      const reader = res.body?.getReader();
      if (reader === undefined) throw new Error("the gateway sent an empty reply");
      const decoder = new TextDecoder();
      let buffer = "";
      let finished = false;
      while (!finished) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const raw of lines) {
          const line = raw.replace(/\r$/, "");
          if (!line.startsWith("data:")) continue;
          const data = line.slice(5).trim();
          if (data === "[DONE]" || take(deltaOf(data))) {
            finished = true;
            break;
          }
        }
      }
      await reader.cancel().catch(() => undefined);
    } else {
      const content = (parseJson(await readCapped(res, MAX_JSON_BYTES)) as { choices?: { message?: { content?: unknown } }[] }).choices?.[0]?.message?.content;
      if (typeof content === "string") take(content);
    }
  } catch (e) {
    if (o.signal?.aborted === true) throw new Error("stopped");
    if (signal.aborted) throw new Error("the gateway took too long");
    throw e instanceof Error && /^(the gateway|HTTP )/.test(e.message) ? e : new Error("the gateway reply was cut off");
  }
  if (reply.trim() === "") throw new Error("the gateway sent an empty reply");
  return reply;
}
