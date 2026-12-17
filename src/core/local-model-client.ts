// A small client for a local OpenAI-compatible gateway (#132). Own code, no dependency.
// Every URL is checked to be loopback again right before the request, redirects are refused, and the key
// goes only into the authorization header: no error text below ever contains the key or a response body.
import { routesOf } from "./model-choice.ts";
import { isLoopbackUrl } from "./local-model.ts";
import { ToolCallBuffer } from "./tool-calls.ts";

export const MAX_REPLY = 32000;
export const MAX_MODELS = 5000;
// 5000 ids with the extra fields a gateway adds to each fit in 4 MiB; 1 MiB could cut a long list.
const MAX_JSON_BYTES = 4 * 1024 * 1024;
/** The limit of a reply is on silence, not on its whole length (P6-129). */
const FIRST_PIECE_MS = 180_000;
const SILENCE_MS = 60_000;

/** Why a call failed, as a stable word beside the sentence. */
export type ErrorCode = "unreachable" | "key-refused" | "no-model" | "quota" | "slow" | "cut-off" | "empty" | "stopped" | "gateway-error" | "bad-answer";

export class GatewayError extends Error {
  readonly code: ErrorCode;
  /** The HTTP status when the failure was one (P6-131 reads it to know that a gateway has no tool support). */
  readonly status: number | undefined;
  constructor(code: ErrorCode, message: string, status?: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/** The code of any error from this client; anything else counts as a gateway error. */
export function codeOf(e: unknown): ErrorCode {
  return e instanceof GatewayError ? e.code : "gateway-error";
}

/** From the status alone: a body is never read for an error, and never put in one. */
function httpError(status: number): GatewayError {
  const code: ErrorCode = status === 401 || status === 403 ? "key-refused" : status === 404 ? "no-model" : status === 429 ? "quota" : "gateway-error";
  return new GatewayError(code, `HTTP ${status}`, status);
}

/** One part of a user turn that carries an image (#142): OpenAI content parts. */
export type ContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

export interface ChatTurn {
  role: "system" | "user" | "assistant";
  content: string | ContentPart[];
}

/** A tool the model may call, in the OpenAI chat format (P6-131). */
export interface ToolSpec {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

/** One call the model made. The arguments are the model's own text, not parsed yet. */
export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

/** The turns of a tool round: the assistant's calls, then one result for each call id. */
export type WireTurn = ChatTurn | { role: "assistant"; content: string | null; tool_calls: ToolCall[] } | { role: "tool"; tool_call_id: string; content: string };

export interface ChatCompletionOptions {
  endpoint: string;
  key?: string | undefined;
  model: string;
  messages: WireTurn[];
  /** Sent as `tools` when not empty. The reply may then end in calls: use chatRound to read them. */
  tools?: ToolSpec[];
  onDelta: (piece: string) => void;
  signal?: AbortSignal;
  /** Silence allowed before the first byte of the reply; default 180 s (a model may still be loading). */
  firstMs?: number;
  /** Silence allowed between two bytes after that; default 60 s. There is no limit on the whole reply. */
  silenceMs?: number;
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
async function call(url: URL, init: RequestInit, signal: AbortSignal, caller?: AbortSignal, silent?: { hit: boolean }): Promise<Response> {
  try {
    return await fetch(url, { ...init, redirect: "error", signal });
  } catch (e) {
    if (caller?.aborted === true) throw new GatewayError("stopped", "stopped");
    if (signal.aborted || silent?.hit === true) throw new GatewayError("slow", "the gateway took too long");
    const cause = (e as { cause?: { message?: unknown } }).cause?.message;
    if (typeof cause === "string" && cause.includes("redirect")) throw new GatewayError("gateway-error", "the gateway answered with a redirect, which is refused");
    throw new GatewayError("unreachable", "could not reach the gateway");
  }
}

export async function readCapped(res: Response, limit: number, onChunk?: () => void): Promise<string> {
  const reader = res.body?.getReader();
  if (reader === undefined) return "";
  const decoder = new TextDecoder();
  let out = "";
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    onChunk?.();
    bytes += value.length;
    if (bytes > limit) {
      await reader.cancel();
      throw new GatewayError("bad-answer", "the gateway answer is too large");
    }
    out += decoder.decode(value, { stream: true });
  }
  return out + decoder.decode();
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new GatewayError("bad-answer", "the gateway did not answer with JSON");
  }
}

/** The model ids of GET <endpoint>/models: strings only, the automatic routes first, then the rest sorted, at most 5000 (routes are never cut). */
export async function listModels(endpoint: string, key?: string, timeoutMs = 10_000, stop?: AbortSignal): Promise<string[]> {
  const url = gatewayUrl(endpoint, "/models");
  const res = await call(url, { method: "GET", headers: headers(key, true) }, AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(stop === undefined ? [] : [stop])]), stop);
  if (!res.ok) {
    await res.body?.cancel();
    throw httpError(res.status);
  }
  const data = (parseJson(await readCapped(res, MAX_JSON_BYTES)) as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) throw new GatewayError("bad-answer", "the gateway sent no model list");
  const ids = data.map((m: unknown) => (m as { id?: unknown } | null)?.id).filter((id): id is string => typeof id === "string" && id !== "");
  const sorted = [...new Set(ids)].sort();
  const routes = new Set(routesOf(sorted).map((r) => r.id));
  return [...sorted.filter((id) => routes.has(id)), ...sorted.filter((id) => !routes.has(id))].slice(0, MAX_MODELS);
}

/** The text and the tool-call pieces of one streamed line. */
function chunkOf(data: string): { content: string; calls: unknown } {
  try {
    const delta = (parseJson(data) as { choices?: { delta?: { content?: unknown; tool_calls?: unknown } }[] }).choices?.[0]?.delta;
    return { content: typeof delta?.content === "string" ? delta.content : "", calls: delta?.tool_calls };
  } catch {
    return { content: "", calls: undefined }; // a keep-alive or an odd line is skipped
  }
}

/** POST <endpoint>/chat/completions with stream: true; returns the whole reply (at most 32000 characters). */
export async function chatCompletion(o: ChatCompletionOptions): Promise<string> {
  return (await chatRound(o)).text;
}

/** One request: the text (streamed to onDelta) and the tool calls the model ended with. Empty only when both are empty. */
export async function chatRound(o: ChatCompletionOptions): Promise<{ text: string; calls: ToolCall[] }> {
  const url = gatewayUrl(o.endpoint, "/chat/completions");
  const ctl = new AbortController();
  const silent = { hit: false };
  let timer: NodeJS.Timeout | undefined;
  // Any byte, even a keep-alive, starts the silence count again. The timer never keeps the process alive.
  const arm = (ms: number): void => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      silent.hit = true;
      ctl.abort();
    }, ms);
    timer.unref();
  };
  const signal = AbortSignal.any([ctl.signal, ...(o.signal === undefined ? [] : [o.signal])]);
  const silence = o.silenceMs ?? SILENCE_MS;
  try {
    arm(o.firstMs ?? FIRST_PIECE_MS);
    const res = await call(url, { method: "POST", headers: headers(o.key, true), body: JSON.stringify({ model: o.model, messages: o.messages, stream: true, ...(o.tools === undefined || o.tools.length === 0 ? {} : { tools: o.tools }) }) }, signal, o.signal, silent);
    if (!res.ok) {
      await res.body?.cancel();
      throw httpError(res.status);
    }
    return await readReply(res, o, signal, () => arm(silence), silent);
  } finally {
    clearTimeout(timer);
  }
}

async function readReply(res: Response, o: ChatCompletionOptions, signal: AbortSignal, alive: () => void, silent: { hit: boolean }): Promise<{ text: string; calls: ToolCall[] }> {
  let reply = "";
  const buffer = new ToolCallBuffer();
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
      if (reader === undefined) throw new GatewayError("empty", "the gateway sent an empty reply");
      const decoder = new TextDecoder();
      let pending = "";
      let finished = false;
      while (!finished) {
        const { done, value } = await reader.read();
        if (done) break;
        alive();
        pending += decoder.decode(value, { stream: true });
        const lines = pending.split("\n");
        pending = lines.pop() ?? "";
        for (const raw of lines) {
          const line = raw.replace(/\r$/, "");
          if (!line.startsWith("data:")) continue;
          const data = line.slice(5).trim();
          const piece = data === "[DONE]" ? undefined : chunkOf(data);
          if (piece !== undefined) buffer.addDelta(piece.calls);
          if (piece === undefined || take(piece.content)) {
            finished = true;
            break;
          }
        }
      }
      // silent: closing the stream after the reply is best effort: the reply is already whole
      await reader.cancel().catch(() => undefined);
    } else {
      const message = (parseJson(await readCapped(res, MAX_JSON_BYTES, alive)) as { choices?: { message?: { content?: unknown; tool_calls?: unknown } }[] }).choices?.[0]?.message;
      buffer.addMessage(message?.tool_calls);
      if (typeof message?.content === "string") take(message.content);
    }
  } catch (e) {
    if (o.signal?.aborted === true) throw new GatewayError("stopped", "stopped");
    if (silent.hit || signal.aborted) throw new GatewayError("slow", "the gateway took too long");
    throw e instanceof GatewayError ? e : new GatewayError("cut-off", "the gateway reply was cut off");
  }
  const calls = buffer.calls();
  if (reply.trim() === "" && calls.length === 0) throw new GatewayError("empty", "the gateway sent an empty reply");
  return { text: reply, calls };
}
