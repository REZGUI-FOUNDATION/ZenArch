// POST /api/assistant/connect (P6-128): connect a local model in one step, as an ndjson stream of steps.
// Mounted by assistant-route.ts after the token check; the write passes readJsonWrite and is not on the phone listener.
// See connect-handshake.ts for the steps. Audited once, as `assistant.connect`: the gateway id, the steps reached and
// the code, never the key.
import { KNOWN_PLACES } from "../core/gateway-discovery.ts";
import type { Place } from "../core/gateway-discovery.ts";
import { checkKey } from "../core/local-model.ts";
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
    const { gatewayId, kind, port, endpoint, name, key, model, lang, again } = b;
    if ([gatewayId, kind, endpoint, name, key, model].some((v) => v !== undefined && typeof v !== "string") || (port !== undefined && !Number.isInteger(port)) || (again !== undefined && typeof again !== "boolean") || (lang !== undefined && lang !== "en" && lang !== "ar")) {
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
      const typed = str(key)?.trim();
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
        steps = out.steps;
        id = out.gatewayId;
      } catch {
        code = "error";
        emit({ step: steps.at(-1) ?? "reach", state: "failed", code, error: "the connect failed" });
      }
      log({ action: "assistant.connect", target: id, detail: { steps, ok: code === undefined, ...(code === undefined ? {} : { code }) } });
      res.end();
    } finally {
      busy = false;
    }
    return true;
  };
}
