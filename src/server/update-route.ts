// /api/update (#111): GET reads the update state; POST /api/update/mode and POST /api/update/install write.
// The token check runs before routes (http.ts); guard.ts lets POST through on these two paths only.
// A write needs a same-origin Origin, JSON (mode only), a small body and an audit entry.
import type { IncomingMessage, ServerResponse } from "node:http";
import { AuditLog } from "../core/audit.ts";
import { readUpdateConfig, writeUpdateConfig } from "../core/update.ts";
import type { UpdateMode } from "../core/update.ts";
import { fetchSiteAllowed, originAllowed } from "./guard.ts";
import { send } from "./http.ts";
import type { Route } from "./http.ts";
import { isUpdateAvailable } from "./update-checker.ts";
import type { UpdateChecker } from "./update-checker.ts";

export const MAX_BODY = 1024;
const JSON_TYPE = "application/json; charset=utf-8";
const MODES: readonly string[] = ["off", "notify", "auto"];

function reply(res: ServerResponse, status: number, body: unknown): true {
  send(res, status, JSON_TYPE, JSON.stringify(body), status === 413 ? { connection: "close" } : {});
  return true;
}

// The body as text, or undefined when it is over the limit (the rest is discarded).
function readBody(req: IncomingMessage): Promise<string | undefined> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        req.removeAllListeners("data");
        req.on("data", () => undefined);
        setTimeout(() => req.destroy(), 2000).unref();
        resolve(undefined);
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

/** When updates are off for this server (zenarch demo), GET /api/update answers a clean "disabled" instead of a 404. */
export function updateDisabledRoute(): Route {
  return (req, res, url) => {
    if (url.pathname !== "/api/update") return false;
    if (req.method !== "GET") return reply(res, 405, { error: "GET only" });
    return reply(res, 200, { disabled: true });
  };
}

export interface UpdateRouteDeps {
  home: string;
  current: string;
  checker: UpdateChecker;
  /** Stop this server and start a new one. Called after the install reply has been sent. */
  restart: () => void;
}

export function updateRoute(deps: UpdateRouteDeps): Route {
  let audit: AuditLog | undefined;
  const log = (action: string, detail: unknown): void => {
    audit ??= new AuditLog(deps.home);
    audit.append({ actor: "board", action, target: "zenarch", detail });
  };
  return async (req, res, url) => {
    if (url.pathname !== "/api/update" && url.pathname !== "/api/update/mode" && url.pathname !== "/api/update/install") return false;
    if (req.method === "GET" || req.method === "HEAD") {
      if (url.pathname !== "/api/update") return reply(res, 405, { error: "POST only" });
      const cfg = readUpdateConfig(deps.home);
      return reply(res, 200, { current: deps.current, latest: cfg.latest ?? null, mode: cfg.mode, lastCheck: cfg.lastCheck ?? null, updateAvailable: isUpdateAvailable(cfg, deps.current) });
    }
    if (url.pathname === "/api/update" || req.method !== "POST") return reply(res, 405, { error: "GET only" });
    const origin = req.headers.origin;
    const site = req.headers["sec-fetch-site"];
    const siteValue = Array.isArray(site) ? site[0] : site;
    const port = Number(req.headers.host?.split(":").pop());
    if (origin === undefined || !originAllowed(origin, port) || !fetchSiteAllowed(siteValue) || (siteValue !== undefined && siteValue !== "same-origin")) {
      return reply(res, 403, { error: "same-origin requests only" });
    }
    if (url.pathname === "/api/update/install") {
      const before = readUpdateConfig(deps.home);
      log("update.install", { from: deps.current, to: before.latest ?? null });
      const result = await deps.checker.installNow();
      if (!result.ok) return reply(res, 500, { error: result.error });
      res.once("finish", () => setTimeout(deps.restart, 300));
      return reply(res, 200, { ok: true, version: result.version, restarting: true });
    }
    if (!(req.headers["content-type"] ?? "").toLowerCase().startsWith("application/json")) return reply(res, 415, { error: "application/json only" });
    const raw = await readBody(req);
    if (raw === undefined) return reply(res, 413, { error: "body over 1 KiB" });
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return reply(res, 400, { error: "bad JSON" });
    }
    const mode = (typeof body === "object" && body !== null ? (body as { mode?: unknown }).mode : undefined);
    if (typeof mode !== "string" || !MODES.includes(mode)) return reply(res, 400, { error: "mode must be off, notify or auto" });
    const cfg = readUpdateConfig(deps.home);
    log("update.mode", { from: cfg.mode, to: mode });
    writeUpdateConfig(deps.home, { ...cfg, mode: mode as UpdateMode });
    if (mode !== "off") deps.checker.refresh();
    return reply(res, 200, { mode });
  };
}
