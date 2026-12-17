// The local server (part 1.8, #61): 127.0.0.1 only, token then cookie. GET and HEAD everywhere; POST only on the write routes (guard.ts).
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { DamagedDocument } from "../core/control.ts";
import { routeFault } from "./fault.ts";
import { BIND_HOST, DEFAULT_PORT } from "./guard.ts";
import { fail, gate, send } from "./request-gate.ts";
import { currentSitrep } from "./source.ts";

export { BIND_HOST, DEFAULT_PORT, send };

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
    const url = await gate(req, res, port, options.liveToken?.() ?? first, options.connect);
    if (url === undefined) return;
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
      // A failed route answers with its code and a ref, and the stack goes to the log (P6-140). A damaged control
      // document still says so, whatever the route (P4-064).
      const { code, ref } = routeFault(e);
      if (res.headersSent) res.destroy();
      else send(res, 500, "application/json; charset=utf-8", JSON.stringify({ error: e instanceof DamagedDocument ? e.message : "ZenArch could not answer. Give the ref to whoever helps you.", code, ref }));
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
