// Find local gateways at fixed loopback places (P6-126, design P6-125 part 1). No other host, no port scan.
// Every probe is a GET with a short limit, redirects refused, the body capped. A key is sent only to the
// saved endpoint of the saved gateway it belongs to, never to a place that was only discovered.
// The kind is a guess from the port; `confirmed` is true only when a second sign in the answer agrees.
import { gatewayUrl, readCapped } from "./local-model-client.ts";
import { readKey, readSettings } from "./local-model.ts";
import { chooseModel, routesOf } from "./model-choice.ts";
import type { ModelRoute } from "./model-choice.ts";

export type GatewayKind = string;
export type GatewayState = "ready" | "needs-key" | "error" | "absent";

export interface DiscoveredGateway {
  kind: GatewayKind;
  port: number;
  endpoint: string;
  /** Set when a saved gateway is on this place. */
  gatewayId?: string;
  name: string;
  state: GatewayState;
  /** How many models it listed (state ready). */
  models?: number;
  /** The gateway's own automatic routes that it lists (state ready). */
  routes?: ModelRoute[];
  /** The model ZenArch would use: the last one used, else an automatic route, else a chat model. */
  suggested?: string;
  /** Why it is an error, a short stable word. */
  code?: string;
  /** A second sign agrees with the kind. False is not a refusal: it only means "a gateway on this port". */
  confirmed: boolean;
}

/** A known place. `sign` is a second sign: the text GET / must give for the kind to be confirmed. */
export interface Place {
  kind: GatewayKind;
  name: string;
  port: number;
  sign?: (body: string) => boolean;
}

const OLLAMA_SIGN = "Ollama is running"; // [TO VERIFY] exact text of Ollama's root answer
const TITLE = /<title>([^<]*)<\/title>/i;

/**
 * The fixed table. Product names are data here only (rule 8). Signs: Ollama answers one exact line;
 * FreeLLMAPI's page title was read on a running copy [TO VERIFY]. OmniRoute (its root redirects, its
 * health answer is generic) and LM Studio have no sign we trust: they stay unconfirmed.
 */
export const KNOWN_PLACES: readonly Place[] = [
  { kind: "freellmapi", name: "FreeLLMAPI", port: 31415, sign: (b) => (TITLE.exec(b)?.[1] ?? "").startsWith("FreeLLMAPI") },
  { kind: "freellmapi", name: "FreeLLMAPI", port: 3001, sign: (b) => (TITLE.exec(b)?.[1] ?? "").startsWith("FreeLLMAPI") },
  { kind: "omniroute", name: "OmniRoute", port: 20128 },
  { kind: "ollama", name: "Ollama", port: 11434, sign: (b) => b === OLLAMA_SIGN },
  { kind: "lmstudio", name: "LM Studio", port: 1234 },
];

export interface DiscoverOptions {
  /** Test hook: other places (fake ports). */
  places?: readonly Place[];
  /** Test hook: other timeout, default 5 s. */
  timeoutMs?: number;
  /** The places about to be asked, before any answer (the connect screen draws a "looking" tile for each). */
  onTargets?: (places: { kind: GatewayKind; port: number; gatewayId?: string }[]) => void;
  /** Each row as soon as its own place answered, so one slow gateway does not hold back the others. */
  onRow?: (row: DiscoveredGateway) => void;
}

// A closed port refuses at once, so only a program that is there but slow uses this time. A running gateway was
// seen to take 2.6 s for its model list on a weak PC (17/12/2026).
const PROBE_MS = 5000;
const MAX_MODELS_BODY = 4 * 1024 * 1024;
const MAX_SIGN_BODY = 16 * 1024;

export type Answer = { status: number; body: string } | "absent" | "slow" | "redirect" | "too-large";

/** One GET. A network failure is "absent", no answer in time is "slow" (something is there); a body over the cap is refused. */
export async function get(url: URL, limit: number, ms: number, key?: string): Promise<Answer> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (key !== undefined && key !== "") headers["authorization"] = `Bearer ${key}`;
  const signal = AbortSignal.timeout(ms);
  try {
    const res = await fetch(url, { method: "GET", headers, redirect: "error", signal });
    if (res.status !== 200) {
      await res.body?.cancel();
      return { status: res.status, body: "" };
    }
    return { status: 200, body: await readCapped(res, limit) };
  } catch (e) {
    if (signal.aborted) return "slow";
    if (e instanceof Error && /too large/.test(e.message)) return "too-large";
    const cause = (e as { cause?: { message?: unknown } }).cause?.message;
    return typeof cause === "string" && cause.includes("redirect") ? "redirect" : "absent";
  }
}

function modelIds(body: string): string[] | undefined {
  try {
    const data = (JSON.parse(body) as { data?: unknown } | null)?.data;
    if (!Array.isArray(data)) return undefined;
    return [...new Set(data.map((m: unknown) => (m as { id?: unknown } | null)?.id).filter((id): id is string => typeof id === "string" && id !== ""))];
  } catch {
    // silent: an answer with no readable model list is reported by the caller as the state bad-answer
    return undefined;
  }
}

interface Target {
  kind: GatewayKind;
  name: string;
  endpoint: string;
  port: number;
  gatewayId?: string;
  key?: string | undefined;
  sign?: Place["sign"];
  /** The model used last, for the active saved gateway only. */
  last?: string | undefined;
}

async function probe(t: Target, ms: number): Promise<DiscoveredGateway> {
  const url = gatewayUrl(t.endpoint, "/models");
  const row: DiscoveredGateway = { kind: t.kind, port: t.port, endpoint: t.endpoint, ...(t.gatewayId === undefined ? {} : { gatewayId: t.gatewayId }), name: t.name, state: "absent", confirmed: false };
  // The second sign is read from the root of the same place, never with a key, at the same time as the model list: the
  // two waits overlap instead of adding up (a slow gateway took both limits one after the other before, P6-163).
  const root = t.sign === undefined ? undefined : get(new URL("/", url), MAX_SIGN_BODY, ms);
  const a = await get(url, MAX_MODELS_BODY, ms, t.key);
  if (a === "absent") return row;
  if (a === "slow") return { ...row, state: "error", code: "slow" };
  if (a === "redirect") return { ...row, state: "error", code: "redirect" };
  if (a === "too-large") return { ...row, state: "error", code: "too-large" };
  if (a.status === 401 || a.status === 403) row.state = "needs-key";
  else if (a.status !== 200) return { ...row, state: "error", code: `http-${a.status}` };
  else {
    const ids = modelIds(a.body);
    if (ids === undefined) return { ...row, state: "error", code: "bad-answer" };
    if (ids.length === 0) return { ...row, state: "error", code: "no-model" };
    row.state = "ready";
    row.models = ids.length;
    row.routes = routesOf(ids);
    const suggested = chooseModel(ids, t.last);
    if (suggested !== undefined) row.suggested = suggested;
  }
  if (t.sign !== undefined && root !== undefined) {
    const r = await root;
    row.confirmed = typeof r === "object" && r.status === 200 && t.sign(r.body);
  }
  return row;
}

/** Look at the known places and the saved gateways, all at once. */
export async function discoverGateways(home: string, o: DiscoverOptions = {}): Promise<DiscoveredGateway[]> {
  const places = o.places ?? KNOWN_PLACES;
  const ms = o.timeoutMs ?? PROBE_MS;
  const settings = readSettings(home);
  const saved = settings.gateways;
  const targets: Target[] = places.map((p) => ({ kind: p.kind, name: p.name, port: p.port, endpoint: `http://127.0.0.1:${p.port}/v1`, ...(p.sign === undefined ? {} : { sign: p.sign }) }));
  for (const g of saved) {
    const port = Number(new URL(g.endpoint).port) || 80;
    const at = targets.find((t) => t.gatewayId === undefined && t.endpoint === g.endpoint);
    const known = places.find((p) => p.port === port);
    // The key is read for a saved gateway only and goes to its own saved endpoint (a place that merges with it has the same address).
    const own = { gatewayId: g.id, name: g.name, key: readKey(home, g.id), last: g.id === settings.active ? settings.local.model : undefined };
    if (at !== undefined) Object.assign(at, own);
    else targets.push({ kind: known?.kind ?? "other", port, endpoint: g.endpoint, ...own, ...(known?.sign === undefined ? {} : { sign: known.sign }) });
  }
  o.onTargets?.(targets.map((t) => ({ kind: t.kind, port: t.port, ...(t.gatewayId === undefined ? {} : { gatewayId: t.gatewayId }) })));
  return Promise.all(targets.map((t) => probe(t, ms).then((row) => (o.onRow?.(row), row))));
}
