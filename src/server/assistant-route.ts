// /api/assistant and /api/chat/local (#132): the local model settings and the chat with a loopback
// OpenAI-compatible gateway. The token check runs first (http.ts); every POST also passes readJsonWrite.
// The key is read here, sent to the gateway only, and never put in a response, an audit entry or a log.
import { randomUUID } from "node:crypto";
import { REPLY_LANGUAGE, systemPrompt } from "../core/assistant-skill.ts";
import { AuditLog } from "../core/audit.ts";
import { appendInbox, appendOutbox, MAX_TEXT, readMessages } from "../core/chat.ts";
import { chatWithTools } from "../core/assistant-tools.ts";
import { codeOf, GatewayError, listModels } from "../core/local-model-client.ts";
import { publicSettings, readKey, readSettings, saveSettings } from "../core/local-model.ts";
import { chooseModel } from "../core/model-choice.ts";
import { gateTurns } from "../core/send-gate.ts";
import { DESTINATIONS } from "../core/sensitivity.ts";
import { assistantFacts, zenarchVersion } from "./assistant-facts.ts";
import { assistantTools } from "./assistant-toolset.ts";
import type { PartsNow } from "./assistant-place-tools.ts";
import { buildConnectPlan } from "./connect-claude.ts";
import { assistantConnectRoute } from "./assistant-connect-route.ts";
import type { HandshakeDeps } from "./connect-handshake.ts";
import { Health } from "../core/repair/check.ts";
import { checkContext } from "../core/repair/checks.ts";
import { GatewayWatch } from "./gateway-watch.ts";
import { switchRoute } from "./gateway-switch-route.ts";
import { detectRoute } from "./detect-route.ts";
import { gatewaysRoute, hideKey } from "./gateways-route.ts";
import type { DiscoverOptions } from "../core/gateway-discovery.ts";
import type { SettingsPatch } from "../core/local-model.ts";
import { SECURITY_HEADERS } from "./guard.ts";
import { attachTo, resolveFiles } from "./local-attach.ts";
import { DEFAULT_THREAD, isThreadId, listThreads, LOCAL, threadSession } from "./local-threads.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

const MAX_TURNS = 20;
const MAX_HISTORY_CHARS = 24000;

// The language line moved to the skill (P6-130); still exported here for the callers that import it from the route.
export { REPLY_LANGUAGE };

/** The thread's last turns, oldest first. `last` is the id of the message being answered: it always goes last (P1-068). */
export function historyFor(home: string, thread: string = DEFAULT_THREAD, last?: string): { role: "user" | "assistant"; content: string }[] {
  const msgs = readMessages(home, threadSession(thread), MAX_TURNS);
  // A message sent in the same millisecond as the previous reply sorts before it (inbox first, chat.ts).
  const at = last === undefined ? -1 : msgs.findIndex((m) => m.dir === "in" && m.id === last);
  if (at >= 0) msgs.push(...msgs.splice(at, 1));
  // A line ZenArch wrote (the check after a connect) is never the model's own word: it goes as a plain line that names its source (P6-128).
  const turns = msgs.map((m) => (m.from === "zenarch" ? { role: "user" as const, content: `[A message from ZenArch itself, not from you: ${m.text}]` } : { role: m.dir === "in" ? ("user" as const) : ("assistant" as const), content: m.text }));
  let total = turns.reduce((n, t) => n + t.content.length, 0);
  while (turns.length > 1 && total > MAX_HISTORY_CHARS) total -= turns.shift()?.content.length ?? 0;
  return turns;
}

function asObject(body: unknown): Record<string, unknown> {
  return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
}


function patchFrom(b: Record<string, unknown>): SettingsPatch | undefined {
  const patch: SettingsPatch = {};
  if (b["choice"] !== undefined) {
    if (b["choice"] !== "claude" && b["choice"] !== "local") return undefined;
    patch.choice = b["choice"];
  }
  for (const name of ["enabled", "images"] as const) {
    const v = b[name];
    if (v === undefined) continue;
    if (typeof v !== "boolean") return undefined;
    patch[name] = v;
  }
  for (const name of ["endpoint", "model", "key"] as const) {
    const v = b[name];
    if (v === undefined) continue;
    if (typeof v !== "string") return undefined;
    patch[name] = v;
  }
  return patch;
}

/** What the connect handshake reads from the server; the defaults run the real checks and read Claude Code's real settings. */
export type ConnectDeps = Partial<Omit<HandshakeDeps, "home">>;

export function assistantRoute(home: string, discovery: DiscoverOptions = {}, connectDeps: ConnectDeps = {}, watch?: GatewayWatch, parts?: PartsNow, onModel?: () => void): Route {
  let audit: AuditLog | undefined;
  let busy = false;
  const log = (input: { action: string; target: string; detail: unknown }): void => {
    audit ??= new AuditLog(home);
    audit.append({ actor: "board", ...input });
  };
  const gateways = gatewaysRoute(home, log);
  const detect = detectRoute(home, discovery);
  // Without the server's watcher (tests) one is made that never looks: no page is open to it.
  const watcher = watch ?? new GatewayWatch({ home, pages: () => 0 });
  const switching = switchRoute(home, watcher, log, onModel);
  const connect = assistantConnectRoute({ home, parts: (areas) => new Health(checkContext(home)).run(areas), claudeConnected: () => buildConnectPlan().state === "connected", ...(onModel === undefined ? {} : { onModel }), ...connectDeps }, log, discovery.places);

  const settingsRoute: Route = async (req, res, url) => {
    if (url.pathname === "/api/assistant") {
      if (req.method === "GET" || req.method === "HEAD") return reply(res, 200, { ...publicSettings(home), gatewayWatch: watcher.view() });
      const body = await readJsonWrite(req, res);
      if (body === undefined) return true;
      const patch = patchFrom(asObject(body));
      if (patch === undefined) return reply(res, 400, { error: "choice is claude or local, enabled and images are true or false, the rest are text" });
      let saved;
      try {
        saved = saveSettings(home, patch);
      } catch (e) {
        return reply(res, 400, { error: hideKey(e, patch.key) });
      }
      onModel?.();
      const keyChanged = patch.key === undefined ? "kept" : patch.key.trim() === "" ? "removed" : "set";
      log({ action: "assistant.settings", target: "local-model", detail: { choice: saved.choice ?? null, enabled: saved.local.enabled, endpointSet: saved.local.endpoint !== "", modelSet: saved.local.model !== "", keyChanged } });
      return reply(res, 200, saved);
    }
    return (await gateways(req, res, url)) || (await detect(req, res, url)) || (await connect(req, res, url)) || switching(req, res, url);
  };

  return async (req, res, url) => {
    if (url.pathname === "/api/chat/local/threads") {
      if (req.method !== "GET" && req.method !== "HEAD") return reply(res, 405, { error: "GET only" });
      return reply(res, 200, { threads: listThreads(home) });
    }
    if (url.pathname !== "/api/chat/local") return settingsRoute(req, res, url);
    if (req.method === "GET" || req.method === "HEAD") {
      const thread = url.searchParams.get("thread") ?? DEFAULT_THREAD;
      if (!isThreadId(thread)) return reply(res, 400, { error: "invalid thread" });
      const s = readSettings(home).local;
      return reply(res, 200, { enabled: s.enabled, model: s.model, thread, messages: readMessages(home, threadSession(thread)) });
    }
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const thread = asObject(body)["thread"] ?? DEFAULT_THREAD;
    if (!isThreadId(thread)) return reply(res, 400, { error: "invalid thread" });
    const session = threadSession(thread);
    const text = asObject(body)["text"];
    if (typeof text !== "string" || text.trim() === "" || text.length > MAX_TEXT) return reply(res, 400, { error: `text must be 1 to ${MAX_TEXT} characters` });
    const s = readSettings(home).local;
    if (!s.enabled || s.endpoint === "") return reply(res, 409, { error: "the local model is off" });
    const found = resolveFiles(home, LOCAL, asObject(body)["files"]);
    if ("error" in found) return reply(res, 400, { error: found.error });
    const attached = attachTo(text, found.uploads, s.images);
    if ("error" in attached) return reply(res, 400, { error: attached.error });
    if (busy) return reply(res, 409, { error: "a reply is still running" });
    busy = true;
    const key = readKey(home);
    const abort = new AbortController();
    res.on("close", () => {
      if (!res.writableFinished) abort.abort();
    });
    try {
      const id = randomUUID();
      const sent = appendInbox(home, session, text, id, attached.files);
      log({ action: "chat.local.send", target: s.model === "" ? "(automatic)" : s.model, detail: { message: id, length: text.length, thread } });
      res.writeHead(200, { ...SECURITY_HEADERS, "content-type": "application/x-ndjson; charset=utf-8" });
      const line = (v: unknown): void => {
        if (!res.destroyed) res.write(`${JSON.stringify(v)}\n`);
      };
      line({ message: sent });
      try {
        // No model saved: use the one the gateway suggests now (its own automatic route, else a chat model).
        const model = s.model !== "" ? s.model : chooseModel(await listModels(s.endpoint, key));
        if (model === undefined) throw new GatewayError("no-model", "the gateway lists no model to use");
        // P6-130: the skill core, the facts and the topics of this question. It still passes the gate below.
        const system = systemPrompt({ text, facts: assistantFacts(home, model) });
        // P4-030: protected data (S3) never reaches the model; a held turn is replaced and audited, never its text.
        const gated = gateTurns([{ role: "system", content: system }, ...historyFor(home, thread, id).slice(0, -1), { role: "user", content: attached.content }], DESTINATIONS["local-model"]!);
        for (const h of gated.held) log({ action: "send.held", target: "local-model", detail: { level: h.label.level, reason: h.label.reason, turn: h.index, thread } });
        // P6-131: the read-only tools, the guides and one suggested button. Each run is audited by name, never content.
        const tools = assistantTools(home, zenarchVersion(), (action) => line({ action }), parts);
        const onRun = (name: string): void => log({ action: "chat.local.tool", target: name, detail: { message: id, thread } });
        const full = await chatWithTools({ endpoint: s.endpoint, key, model, messages: gated.turns, tools, home, onRun, onDelta: (delta) => line({ delta }), signal: abort.signal });
        line({ reply: appendOutbox(home, session, id, full) });
      } catch (e) {
        line({ error: hideKey(e, key), code: codeOf(e) });
        watcher.chatFailed(codeOf(e)); // P6-132: a gateway that cannot be reached is looked at now
      }
      res.end();
    } finally {
      busy = false;
    }
    return true;
  };
}
