// The saved local gateways (P1-095, #247): add or edit one, remove one, pick the active gateway and model,
// and test a gateway's models. Mounted by assistant-route.ts after the token check (http.ts); every POST
// passes readJsonWrite. A saved key goes only to its own gateway's saved endpoint, and never into a
// response, an audit entry or a log.
import { listModels } from "../core/local-model-client.ts";
import { checkKey, normalizeEndpoint, publicSettings, readKey, readSettings, removeGateway, saveGateway, useGateway } from "../core/local-model.ts";
import type { GatewayInput } from "../core/local-model.ts";
import { chooseModel, routesOf } from "../core/model-choice.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export type Log = (input: { action: string; target: string; detail: unknown }) => void;

function asObject(body: unknown): Record<string, unknown> {
  return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
}

/** The error text with any key replaced, so a gateway that echoes the key never leaks it. */
export function hideKey(e: unknown, key: string | undefined): string {
  const text = e instanceof Error ? e.message : "the request failed";
  return key !== undefined && key !== "" ? text.split(key).join("[key]") : text;
}

function gatewayFrom(b: Record<string, unknown>): GatewayInput | undefined {
  const { id, name, endpoint, images, key } = b;
  if (typeof name !== "string" || typeof endpoint !== "string") return undefined;
  if ((id !== undefined && typeof id !== "string") || (images !== undefined && typeof images !== "boolean") || (key !== undefined && typeof key !== "string")) return undefined;
  return { name, endpoint, ...(id === undefined ? {} : { id }), ...(images === undefined ? {} : { images }), ...(key === undefined ? {} : { key }) };
}

const keyChange = (key: string | undefined): string => (key === undefined ? "kept" : key.trim() === "" ? "removed" : "set");

export function gatewaysRoute(home: string, log: Log): Route {
  return async (req, res, url) => {
    const p = url.pathname;
    if (p !== "/api/assistant/gateways" && p !== "/api/assistant/gateways/remove" && p !== "/api/assistant/use" && p !== "/api/assistant/test") return false;
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = asObject(body);
    if (p === "/api/assistant/test") return testGateway(home, b, res);
    if (p === "/api/assistant/gateways") {
      const input = gatewayFrom(b);
      if (input === undefined) return reply(res, 400, { error: "name and endpoint are text, id and key are text, images is true or false" });
      let id: string;
      try {
        id = saveGateway(home, input);
      } catch (e) {
        return reply(res, 400, { error: hideKey(e, input.key) });
      }
      log({ action: "assistant.gateway.save", target: id, detail: { added: input.id === undefined, images: input.images ?? null, keyChanged: keyChange(input.key) } });
      return reply(res, 200, { id, ...publicSettings(home) });
    }
    const id = b["id"];
    if (typeof id !== "string") return reply(res, 400, { error: "id is text" });
    if (p === "/api/assistant/gateways/remove") {
      try {
        removeGateway(home, id);
      } catch (e) {
        return reply(res, 404, { error: hideKey(e, undefined) });
      }
      log({ action: "assistant.gateway.remove", target: id, detail: {} });
      return reply(res, 200, publicSettings(home));
    }
    const model = b["model"];
    if (typeof model !== "string") return reply(res, 400, { error: "model is text" });
    try {
      useGateway(home, id, model);
    } catch (e) {
      return reply(res, 400, { error: hideKey(e, undefined) });
    }
    log({ action: "assistant.gateway.use", target: id, detail: { modelSet: model.trim() !== "" } });
    return reply(res, 200, publicSettings(home));
  };
}

/**
 * The models of a gateway. `id` names a saved gateway (the active one by default); `endpoint` and `key`
 * test values not saved yet. The saved key of a gateway is sent only to that gateway's saved endpoint.
 */
async function testGateway(home: string, b: Record<string, unknown>, res: Parameters<Route>[1]): Promise<true> {
  const saved = readSettings(home);
  const id = typeof b["id"] === "string" ? b["id"] : saved.active;
  const target = saved.gateways.find((g) => g.id === id);
  if (typeof b["id"] === "string" && target === undefined) return reply(res, 200, { ok: false, error: "no saved gateway has this id" });
  const given = typeof b["key"] === "string" ? b["key"].trim() : "";
  let key: string | undefined = given === "" ? undefined : given;
  try {
    const endpoint = typeof b["endpoint"] === "string" && b["endpoint"].trim() !== "" ? normalizeEndpoint(b["endpoint"]) : (target?.endpoint ?? "");
    if (endpoint === "") return reply(res, 200, { ok: false, error: "set the endpoint first" });
    if (key !== undefined) checkKey(key);
    else if (target !== undefined && endpoint === target.endpoint) key = readKey(home, target.id);
    const models = await listModels(endpoint, key);
    const last = target !== undefined && target.id === saved.active && endpoint === target.endpoint ? saved.local.model : undefined;
    const suggested = chooseModel(models, last);
    return reply(res, 200, { ok: true, models, routes: routesOf(models), ...(suggested === undefined ? {} : { suggested }) });
  } catch (e) {
    return reply(res, 200, { ok: false, error: hideKey(e, key) });
  }
}
