// POST /api/gateways/ask (P5-070): one task to a saved gateway and model. The answer comes back as an
// untrusted draft with a fixed model warning and lives only in the response: nothing is stored. The audit
// keeps the gateway id, the model and the sizes, never the prompt or the answer. The saved key goes only
// to its own gateway's saved endpoint (the loopback checks of the client apply).
import { AuditLog } from "../core/audit.ts";
import { chatCompletion, codeOf } from "../core/local-model-client.ts";
import { readKey, readSettings } from "../core/local-model.ts";
import { hideKey } from "./gateways-route.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export const MAX_PROMPT = 20_000;
export const MAX_SYSTEM = 4_000;
const MAX_MODEL = 200;
const ASK_MS = 120_000;
const MAX_ANSWER = 64 * 1024;
const BODY_LIMIT = 128 * 1024;

const warningOf = (model: string): string => `Untrusted draft from a gateway model (${model}). Check it before you use it; it is not a decision and not the lead.`;

export function gatewayAskRoute(home: string): Route {
  let audit: AuditLog | undefined;
  const log = (gatewayId: string, model: string, promptLength: number, answerLength: number, result: string): void => {
    audit ??= new AuditLog(home);
    audit.append({ actor: "board", action: "gateway.ask", target: gatewayId, detail: { model, promptLength, answerLength, result } });
  };
  return async (req, res, url) => {
    if (url.pathname !== "/api/gateways/ask") return false;
    const body = await readJsonWrite(req, res, BODY_LIMIT);
    if (body === undefined) return true;
    const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
    const { gatewayId, model, prompt, system } = b;
    if (typeof gatewayId !== "string" || typeof model !== "string" || model.trim() === "" || model.length > MAX_MODEL) return reply(res, 400, { error: `gatewayId is text, model is 1 to ${MAX_MODEL} characters` });
    if (typeof prompt !== "string" || prompt.trim() === "" || prompt.length > MAX_PROMPT) return reply(res, 400, { error: `prompt must be 1 to ${MAX_PROMPT} characters` });
    if (system !== undefined && (typeof system !== "string" || system.length > MAX_SYSTEM)) return reply(res, 400, { error: `system is text of at most ${MAX_SYSTEM} characters` });
    const gateway = readSettings(home).gateways.find((g) => g.id === gatewayId);
    if (gateway === undefined) return reply(res, 404, { error: "no saved gateway has this id" });
    const key = readKey(home, gateway.id);
    const name = model.trim();
    const messages = [...(typeof system === "string" && system.trim() !== "" ? [{ role: "system" as const, content: system }] : []), { role: "user" as const, content: prompt }];
    let text: string;
    try {
      text = (await chatCompletion({ endpoint: gateway.endpoint, key, model: name, messages, onDelta: () => undefined, signal: AbortSignal.timeout(ASK_MS) })).slice(0, MAX_ANSWER);
    } catch (e) {
      // The timeout aborts the caller's signal, which the client reports as "stopped"; here it means too slow.
      const code = codeOf(e) === "stopped" ? "slow" : codeOf(e);
      log(gateway.id, name, prompt.length, 0, code);
      return reply(res, 200, { ok: false, code, error: hideKey(e, key) });
    }
    // Logged once, outside the call: a failing audit is not taken for a gateway error.
    log(gateway.id, name, prompt.length, text.length, "ok");
    return reply(res, 200, { draft: true, gatewayId: gateway.id, gatewayName: gateway.name, model: name, text, warning: warningOf(name) });
  };
}
