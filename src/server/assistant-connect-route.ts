// POST /api/assistant/connect (P6-128): connect a local model in one step, as an ndjson stream of steps.
// Mounted by assistant-route.ts after the token check; the write passes readJsonWrite and is not on the phone listener.
// See connect-handshake.ts for the steps. Audited once, as `assistant.connect`: the gateway id, the steps reached and
// the code, never the key.
import { KNOWN_PLACES } from "../core/gateway-discovery.ts";
import type { Place } from "../core/gateway-discovery.ts";
import { KeyError, takeKey } from "../core/app-key.ts";
import { checkKey, readSettings } from "../core/local-model.ts";
import { reportProblem } from "../core/problem-log.ts";
import { SECURITY_HEADERS } from "./guard.ts";
import { handshake, resolveTarget } from "./connect-handshake.ts";
import type { HandshakeDeps, Line } from "./connect-handshake.ts";
import type { Log } from "./gateways-route.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export const CONNECT_PATH = "/api/assistant/connect";

const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

export function assistantConnectRoute(deps: HandshakeDeps, log: Log, places: readonly Place[] = KNOWN_PLACES): Route {
  let busy = false;
  return async (req, res, url) => {
    if (url.pathname !== CONNECT_PATH) return false;
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
    const { gatewayId, kind, port, endpoint, name, key, model, lang, again, keyFrom } = b;
    if ([gatewayId, kind, endpoint, name, key, model, keyFrom].some((v) => v !== undefined && typeof v !== "string") || (port !== undefined && !Number.isInteger(port)) || (again !== undefined && typeof again !== "boolean") || (lang !== undefined && lang !== "en" && lang !== "ar")) {
      return reply(res, 400, { error: "gatewayId, kind, endpoint, name, key and model are text, port is a number, again is true or false, lang is en or ar" });
    }
    let target;
    try {
      let at = str(endpoint);
      let called = str(name);
      if (kind !== undefined || port !== undefined) {
        const place = places.find((p) => p.kind === kind && p.port === port);
        if (place === undefined) throw new Error("this kind and port are not a known place");
        at = `http://127.0.0.1:${place.port}/v1`;
        called ??= place.name;
      }
      // "Use the key from <app>": the server reads it here, so it never reaches the browser. The normal connect below tests it.
      // Only the kind the person clicked for, and only a known place of that kind; the key is in no line, no log, no audit.
      let typed = str(key)?.trim();
      if (keyFrom !== undefined) {
        if (typed !== undefined && typed !== "") throw new Error("give a key or keyFrom, not both");
        // The key goes only to a gateway that is on a known place of that app's own kind (its port), never to another address.
        const saved = str(gatewayId) === undefined ? undefined : readSettings(deps.home).gateways.find((g) => g.id === gatewayId)?.endpoint;
        const target = saved ?? at;
        const port = target === undefined ? NaN : Number(new URL(target).port);
        if (!places.some((p) => p.kind === keyFrom && p.port === port)) throw new Error("keyFrom works only for that app's own gateway");
        try {
          typed = takeKey(String(keyFrom));
        } catch (e) {
          reportProblem("ZEN-CONN-06", { part: `gateway:${String(keyFrom)}` });
          return reply(res, 409, { error: "the key could not be taken from the app", code: "ZEN-CONN-06", why: e instanceof KeyError ? e.code : "unreadable" });
        }
      }
      if (typed !== undefined && typed !== "") checkKey(typed);
      target = resolveTarget(deps.home, { ...(str(gatewayId) === undefined ? {} : { gatewayId: str(gatewayId) }), ...(at === undefined ? {} : { endpoint: at }), ...(called === undefined ? {} : { name: called }), ...(typed === undefined || typed === "" ? {} : { key: typed }) });
    } catch (e) {
      return reply(res, 400, { error: e instanceof Error ? e.message : "the request is not valid" });
    }
    if (busy) return reply(res, 409, { error: "a connect is already running" });
    busy = true;
    const abort = new AbortController();
    res.on("close", () => {
      if (!res.writableFinished) abort.abort();
    });
    try {
      res.writeHead(200, { ...SECURITY_HEADERS, "content-type": "application/x-ndjson; charset=utf-8" });
      const emit = (l: Line): void => {
        if (!res.destroyed) res.write(`${JSON.stringify(l)}\n`);
      };
      let code: string | undefined;
      let steps: string[] = [];
      let id = target.savedId ?? "(new)";
      try {
        const out = await handshake(deps, { target, lang: lang === "ar" ? "ar" : "en", ...(str(model) === undefined ? {} : { model: str(model) }), again: again === true }, emit, abort.signal);
        if (!out.ok) code = out.code;
        else deps.onModel?.();
        steps = out.steps;
        id = out.gatewayId;
      } catch {
        code = "error";
        emit({ step: steps.at(-1) ?? "reach", state: "failed", code, error: "the connect failed" });
      }
      log({ action: "assistant.connect", target: id, detail: { steps, ok: code === undefined, ...(code === undefined ? {} : { code }), ...(keyFrom === undefined ? {} : { keyFrom: String(keyFrom) }) } });
      res.end();
    } finally {
      busy = false;
    }
    return true;
  };
}
