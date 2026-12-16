// The local server (part 1.8, #61): 127.0.0.1 only, read only, token then cookie.
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { DamagedDocument } from "../core/control.ts";
import { COOKIE_NAME, cookieName, readCookie, refusal, SECURITY_HEADERS, TOKEN_HEADER, tokenCookie, tokenMatches } from "./guard.ts";
import { currentSitrep } from "./source.ts";

export const DEFAULT_PORT = 3700;
export const BIND_HOST = "127.0.0.1";

/** A route answers and returns true, or returns false to let the next one try. */
export type Route = (req: IncomingMessage, res: ServerResponse, url: URL) => boolean | Promise<boolean>;

/** Counts writes (non-GET requests) in flight, so the auto-updater never restarts during one. */
export interface Activity {
  inFlight: number;
  /** Date.now() when the last write finished (0: none yet). */
  lastEnd: number;
}

export interface ServerOptions {
  home: string;
  /** Default 3700; 0 picks a free port (tests). */
  port?: number;
  /** Only 127.0.0.1 is accepted until authentication exists (AGENTS.md rule 6). */
  host?: string;
  token?: string;
  /** The token as it is now (P2-121): read for each request, so a rotation takes effect at once. Defaults to `token`. */
  liveToken?: () => string;
  /** Extra routes, tried after the built-in ones (static files, the stream). */
  routes?: Route[];
  /** The bridged tools' door (P5-013): tried for /connect/ paths before the server token check; it checks its own token. */
  connect?: Route;
  activity?: Activity;
}

export interface RunningServer {
  port: number;
  token: string;
  /** Open this once: it swaps the token for a cookie. */
  startUrl: string;
  close(): Promise<void>;
}

const MESSAGES: Record<number, string> = {
  401: "Open the start URL that the ZenArch server printed.",
  403: "Cross-site request refused.",
  404: "Not found.",
  405: "Read only: ZenArch accepts GET and HEAD, and POST on the chat, open-folder, upload, assistant, update, decision, task, agent lead, lead cap, quiet hours, lead wake, lock release, autonomy, personal deny list, remembered approvals, forget, connect and connection routes only.",
  421: "Unknown host: ZenArch answers on 127.0.0.1 only.",
  500: "Internal error.",
};

export function send(res: ServerResponse, status: number, type: string, body: string | Buffer, extra: Record<string, string> = {}): void {
  res.writeHead(status, { ...SECURITY_HEADERS, "content-type": type, ...extra });
  res.end(body);
}

/** Shown when a browser opens the cockpit without being signed in (#166): one step, in both languages. */
const SIGN_IN_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>ZenArch</title></head>
<body>
<h1>ZenArch</h1><p>Type <code>zenarch</code> in a terminal. It opens this page signed in.</p>
<p dir="rtl" lang="ar">اكتب <code>zenarch</code> في الطرفية، فتُفتح هذه الصفحة وأنت داخل.</p></body></html>\n`;

function fail(res: ServerResponse, status: number): void {
  send(res, status, "text/plain; charset=utf-8", `${MESSAGES[status] ?? "Error."}\n`, status === 405 ? { allow: "GET, HEAD" } : {});
}

const PLACEHOLDER = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>ZenArch</title></head>
<body><h1>ZenArch</h1><p>The server is running. The screen arrives in part 1.9.</p>
<p><a href="/api/sitrep">Situation report (JSON)</a></p></body></html>\n`;

export async function startServer(options: ServerOptions): Promise<RunningServer> {
  const host = options.host ?? BIND_HOST;
  if (host !== BIND_HOST) throw new Error(`ZenArch binds ${BIND_HOST} only; "${host}" needs authentication, which does not exist yet`);
  const first = options.token ?? randomBytes(32).toString("base64url");
  const routes = options.routes ?? [];
  let port = options.port ?? DEFAULT_PORT;

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const token = options.liveToken?.() ?? first;
    const url = new URL(req.url ?? "/", `http://${BIND_HOST}:${port}`);
    const status = refusal({ method: req.method, host: req.headers.host, origin: req.headers.origin, fetchSite: header(req, "sec-fetch-site") }, port, url.pathname);
    if (status !== undefined) return fail(res, status);
    if (url.pathname.startsWith("/connect/")) {
      if (options.connect !== undefined && (await options.connect(req, res, url))) return;
      return fail(res, 404);
    }
    const given = url.searchParams.get("token");
    if (given !== null) {
      if (!tokenMatches(given, token)) return fail(res, 401);
      return send(res, 303, "text/plain; charset=utf-8", "", { location: url.pathname, "set-cookie": tokenCookie(token, port) });
    }
    const cookie = readCookie(req.headers.cookie, cookieName(port)) ?? readCookie(req.headers.cookie, COOKIE_NAME); // the old shared name is still read; the reply sets the new one
    if (!tokenMatches(cookie ?? header(req, TOKEN_HEADER), token)) {
      if (req.method === "GET" && !url.pathname.startsWith("/api/") && (header(req, "accept") ?? "").includes("text/html")) return send(res, 401, "text/html; charset=utf-8", SIGN_IN_PAGE);
      return fail(res, 401);
    }
    if (cookie !== undefined) res.setHeader("set-cookie", tokenCookie(token, port)); // the open cockpit keeps its cookie fresh
    if (url.pathname === "/api/sitrep") return send(res, 200, "application/json; charset=utf-8", JSON.stringify(currentSitrep(options.home, new Date(), true))); // the local UI: with full folder paths (P1-092)
    for (const route of routes) if (await route(req, res, url)) return;
    if (url.pathname === "/") return send(res, 200, "text/html; charset=utf-8", PLACEHOLDER);
    fail(res, 404);
  };

  const act = options.activity;
  const server = createServer((req, res) => {
    if (act !== undefined && req.method !== "GET" && req.method !== "HEAD") {
      act.inFlight++;
      res.once("close", () => {
        act.inFlight--;
        act.lastEnd = Date.now();
      });
    }
    handle(req, res).catch((e: unknown) => {
      // A damaged control document says so, whatever the route (P4-064); any other failure says nothing.
      if (!res.headersSent && e instanceof DamagedDocument) send(res, 500, "application/json; charset=utf-8", JSON.stringify({ error: e.message }));
      else if (!res.headersSent) fail(res, 500);
      else res.destroy();
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, BIND_HOST, () => resolve());
  });
  port = (server.address() as AddressInfo).port;
  return {
    port,
    token: first,
    startUrl: `http://${BIND_HOST}:${port}/?token=${first}`,
    close: () => new Promise<void>((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    }),
  };
}

function header(req: IncomingMessage, name: string): string | undefined {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v;
}
