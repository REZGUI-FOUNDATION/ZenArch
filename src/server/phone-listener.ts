// The second listener for paired phones (task P6-003, design docs/design/P6-001-phone-access.md).
// Off by default: serve.ts starts it only when phone.json is on and its private address is on an interface
// of this PC (phone.ts). Its own guard: the Host must be exactly <address>:<port>, a present Origin must be
// http://<address>:<port>, cross-site requests are refused, and every path but /pair needs the cookie of a
// live paired phone (phones.ts). The start token and its cookie are never accepted here. GET and HEAD only,
// plus POST on the phone write paths (P6-013 adds them). The 127.0.0.1 listener is not changed.
// HTTPS (P6-015): with a certificate and key in phone.json (or passed in), it serves https and expects
// https Origins; the phone cookie then carries Secure (phoneCookie). Unreadable files stop the start.
import { routeFault } from "./fault.ts";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createServer as createTlsServer } from "node:https";
import type { AddressInfo } from "node:net";
import { isIPv6 } from "node:net";

import { readPhoneSettings } from "../core/phone.ts";
import { phoneForToken } from "../core/phones.ts";
import { rateLimiter } from "./connect-route.ts";
import { phoneOf } from "./phone-request.ts";
import { currentSitrep } from "./source.ts";
import { fetchSiteAllowed, readCookie } from "./guard.ts";
import { send } from "./http.ts";
import type { Route } from "./http.ts";

export { phoneOf } from "./phone-request.ts";

export const PHONE_COOKIE = "zenarch_phone";
export const PAIR_PATH = "/pair";

/** Paths a phone may POST to: pairing, answering a decision (P6-013), the inbox read state (P6-049), a capture
 *  (P6-064), the emergency stop (P6-018; it only adds safety, and resuming stays on the PC). Never a
 *  chat, a launch, autonomy, the assistant, the update, connections, phone settings or pairing codes. */
export const PHONE_WRITE_PATHS: readonly string[] = [PAIR_PATH, "/api/decisions/answer", "/api/tasks/step/answer", "/api/inbox/read", "/api/captures", "/api/captures/sort", "/api/halt", "/api/push"];
/** Data requests a minute per paired phone (P6-001); beyond, 429. The page's own files do not count (P6-018):
 *  opening it twice would use most of the minute, and the live stream would then be refused. */
export const PHONE_RATE_PER_MINUTE = 60;

export interface PhoneListenerOptions {
  home: string;
  /** The private address from phone.json; the Host and Origin must name it. */
  address: string;
  port: number;
  /** Where to bind; defaults to `address`. Tests bind 127.0.0.1 and send the Host of `address`. */
  bind?: string;
  /** The pairing page and route (P6-013); tried before the cookie check. */
  pair?: Route;
  /** Routes for signed-in phones. */
  routes: Route[];
  /** Certificate and key file paths; default: those in phone.json, if both are set. */
  tls?: { cert: string; key: string };
}

export interface PhoneListener {
  port: number;
  /** True when it serves https. */
  secure: boolean;
  close(): Promise<void>;
}

const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>ZenArch</title></head>
<body><h1>ZenArch</h1><p>This phone is not paired. On the PC, open Settings, Phone, and pair it.</p>
<p dir="rtl" lang="ar">هذا الهاتف غير مقترن. على الحاسوب افتح الإعدادات ثم الهاتف واقرنه.</p></body></html>\n`;

/** The Host value of this listener: brackets around an IPv6 address. Pure. */
export function phoneHost(address: string, port: number): string {
  return `${isIPv6(address) ? `[${address}]` : address}:${port}`;
}

/** The Set-Cookie value of a paired phone's token: HttpOnly, SameSite=Strict, 30 days, and Secure over https. */
export function phoneCookie(token: string, secure: boolean): string {
  return `${PHONE_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${30 * 24 * 3600}${secure ? "; Secure" : ""}`;
}

/** The status that refuses this request before any cookie check, or undefined. Pure. */
export function phoneRefusal(req: { method?: string | undefined; host?: string | undefined; origin?: string | undefined; fetchSite?: string | undefined }, address: string, port: number, path: string, secure = false): 403 | 405 | 421 | undefined {
  const host = phoneHost(address, port).toLowerCase();
  if (req.host?.toLowerCase() !== host) return 421;
  if ((req.origin !== undefined && req.origin.toLowerCase() !== `${secure ? "https" : "http"}://${host}`) || !fetchSiteAllowed(req.fetchSite)) return 403;
  const write = req.method === "POST" && PHONE_WRITE_PATHS.includes(path);
  if (req.method !== "GET" && req.method !== "HEAD" && !write) return 405;
  return undefined;
}

/** GET /api/sitrep for a phone: the same report, without full folder paths (P1-092 keeps those on the PC). */
export function phoneSitrepRoute(home: string): Route {
  return (req, res, url) => {
    if (url.pathname !== "/api/sitrep" || req.method !== "GET") return false;
    send(res, 200, "application/json; charset=utf-8", JSON.stringify(currentSitrep(home, new Date(), false, true)));
    return true;
  };
}

const header = (req: IncomingMessage, name: string): string | undefined => {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v;
};

export async function startPhoneListener(options: PhoneListenerOptions): Promise<PhoneListener> {
  let port = options.port;
  const saved = readPhoneSettings(options.home);
  const files = options.tls ?? (saved.cert !== undefined && saved.key !== undefined ? { cert: saved.cert, key: saved.key } : undefined);
  const tls = files === undefined ? undefined : { cert: readFileSync(files.cert), key: readFileSync(files.key) };
  const secure = tls !== undefined;
  const allow = rateLimiter(PHONE_RATE_PER_MINUTE, Date.now, 60_000);
  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const url = new URL(req.url ?? "/", "http://phone");
    const status = phoneRefusal({ method: req.method, host: req.headers.host, origin: req.headers.origin, fetchSite: header(req, "sec-fetch-site") }, options.address, port, url.pathname, secure);
    if (status !== undefined) return send(res, status, "text/plain; charset=utf-8", `${status === 421 ? "Unknown host." : status === 405 ? "Not allowed here." : "Cross-site request refused."}\n`);
    if (url.searchParams.has("token")) return send(res, 401, "text/plain; charset=utf-8", "The start token works on the PC only.\n");
    if ((url.pathname === PAIR_PATH || url.pathname.startsWith(`${PAIR_PATH}/`)) && options.pair !== undefined && (await options.pair(req, res, url))) return;
    const phone = phoneForToken(options.home, readCookie(req.headers.cookie, PHONE_COOKIE));
    if (phone === undefined) {
      if (req.method === "GET" && !url.pathname.startsWith("/api/")) return send(res, 401, "text/html; charset=utf-8", PAGE);
      return send(res, 401, "text/plain; charset=utf-8", "This phone is not paired, or it was revoked.\n");
    }
    if (url.pathname.startsWith("/api/") && !allow(phone.id)) return send(res, 429, "text/plain; charset=utf-8", "Too many requests from this phone: wait a minute.\n");
    phoneOf.set(req, phone);
    for (const route of options.routes) if (await route(req, res, url)) return;
    send(res, 404, "text/plain; charset=utf-8", "Not found.\n");
  };
  const listener = (req: IncomingMessage, res: ServerResponse) => {
    handle(req, res).catch((e: unknown) => {
      const { code, ref } = routeFault(e); // the code and a ref in the answer, the stack in the log (P6-140)
      if (!res.headersSent) send(res, 500, "application/json; charset=utf-8", JSON.stringify({ error: "ZenArch could not answer.", code, ref }));
      else res.destroy();
    });
  };
  const server = tls === undefined ? createServer(listener) : createTlsServer(tls, listener);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, options.bind ?? options.address, () => resolve());
  });
  port = (server.address() as AddressInfo).port;
  return {
    port,
    secure,
    close: () => new Promise<void>((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    }),
  };
}
